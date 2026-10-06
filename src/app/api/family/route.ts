import { timed, withRequestData } from '@/lib/request-data';
import { cachedGraph } from '@/lib/graph-cache';
import { NextRequest } from 'next/server';
import { authorized, errorResponse, HttpError, json } from '@/lib/http';
import { readFamily, storageLabel, writable } from '@/lib/store';
import { summary } from '@/lib/types';
import { generationLabel, Kinship, searchPeople, visiblePeople } from '@/lib/kinship';
import { sessionValid } from '@/lib/auth';
import { isStoredPhoto } from '@/lib/photo-reference';
import { signedPhotoUrl, exportPeopleWithPhotos } from '@/lib/photo-store';
export const runtime = 'nodejs';
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    const session = await authorized(),
      f = await readFamily();
    if (!sessionValid(session, f)) throw new HttpError(401, 'Silakan masuk kembali.');
    const q = req.nextUrl.searchParams,
      kind = q.get('kind') || 'graph',
      active = f.people.filter((p) => !p.archived);
    const byId = new Map(active.map((p) => [p.id, p]));
    if (kind === 'search') {
      const query = (q.get('q') || '').slice(0, 120),
        offset = Math.max(0, Math.min(100000, Number(q.get('offset')) || 0)),
        results = searchPeople(active.map(summary), query);
      return json({
        people: results.slice(offset, offset + 20),
        total: results.length,
        offset,
        revision: f.revision,
      });
    }
    if (kind === 'profile') {
      const p = active.find((p) => p.id === q.get('id'));
      if (!p) throw new HttpError(404, 'Anggota tidak ditemukan.');
      const ref = q.get('ref') || 'siti',
        kinship = new Kinship(f);
      const links = f.parents
        .filter((e) => e.parent === p.id || e.child === p.id)
        .map((e) => ({
          ...e,
          person: summary(byId.get(e.parent === p.id ? e.child : e.parent) || p),
        }))
        .filter((e) => active.some((x) => x.id === (e.parent === p.id ? e.child : e.parent)));
      const partners = f.partners
        .filter((e) => e.a === p.id || e.b === p.id)
        .map((e) => ({
          ...e,
          person: summary(byId.get(e.a === p.id ? e.b : e.a) || p),
        }))
        .filter((e) => active.some((x) => x.id === (e.a === p.id ? e.b : e.a)));
      return json({ person: p, relation: kinship.relate(ref, p.id), links, partners });
    }
    if (kind === 'photo') {
      const p = active.find((p) => p.id === q.get('id'));
      if (!p?.photo) throw new HttpError(404, 'Foto belum tersedia.');
      if (isStoredPhoto(p.photo)) {
        const url = await signedPhotoUrl(p.photo, q.get('size') === 'thumbnail');
        return new Response(null, {
          status: 302,
          headers: {
            Location: url,
            'Cache-Control': 'private, no-store',
            'Referrer-Policy': 'no-referrer',
          },
        });
      }
      const match = p.photo.match(/^data:image\/(webp|png|jpeg);base64,(.+)$/);
      if (!match) throw new HttpError(404, 'Foto tidak tersedia.');
      const etag = `"${f.revision}-${p.version}"`;
      const headers = {
        'Content-Type': `image/${match[1]}`,
        'Cache-Control': 'private, no-cache',
        ETag: etag,
        'X-Content-Type-Options': 'nosniff',
      };
      // Authentication and live revision checks happen before conditional responses.
      if (req.headers.get('if-none-match') === etag)
        return new Response(null, { status: 304, headers });
      return new Response(Buffer.from(match[2], 'base64'), {
        headers,
      });
    }
    if (kind === 'relation') {
      const a = q.get('a') || '',
        b = q.get('b') || '';
      if (!active.some((p) => p.id === a) || !active.some((p) => p.id === b))
        throw new HttpError(404, 'Pilih dua anggota keluarga.');
      const result = new Kinship(f).relate(a, b);
      return json({
        ...result,
        people: result.path.map((id) => summary(byId.get(id)!)),
        a: summary(active.find((p) => p.id === a)!),
        b: summary(active.find((p) => p.id === b)!),
      });
    }
    if (kind === 'meta')
      return json({
        branches: (f.branches || []).map((branch) => ({
          ...branch,
          startingPerson: active.find((person) => person.branchIds?.includes(branch.id))
            ? summary(active.find((person) => person.branchIds?.includes(branch.id))!)
            : null,
          founders: branch.founderIds
            .map((id) => f.people.find((person) => person.id === id))
            .filter((person) => !!person)
            .map(summary),
          count: active.filter((person) => person.branchIds?.includes(branch.id)).length,
        })),
        count: active.length,
        archived: f.people.filter((p) => p.archived).length,
        revision: f.revision,
        role: session.role,
        writable: writable(),
        storage: storageLabel(),
        startingPerson: active.length
          ? summary(
              active.find((p) => p.id === session.personId) ||
                active.find((p) => p.id === 'siti') ||
                active[0],
            )
          : null,
        referencePerson: active.find((p) => p.id === q.get('ref'))
          ? summary(active.find((p) => p.id === q.get('ref'))!)
          : null,
        focusPerson: active.find((p) => p.id === q.get('focus'))
          ? summary(active.find((p) => p.id === q.get('focus'))!)
          : null,
        audit: session.role === 'admin' ? f.audit.slice(-30).reverse() : [],
      });
    if (kind === 'archived') {
      if (session.role !== 'admin') throw new HttpError(403, 'Hanya pengelola.');
      return json({ people: f.people.filter((p) => p.archived).map(summary) });
    }
    if (kind === 'export') {
      if (session.role !== 'admin') throw new HttpError(403, 'Hanya pengelola.');
      return new Response(
        JSON.stringify(
          {
            revision: f.revision,
            branches: f.branches || [],
            people: await exportPeopleWithPhotos(f.people),
            parents: f.parents,
            partners: f.partners,
            audit: f.audit,
          },
          null,
          2,
        ),
        {
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': 'attachment; filename="silsilah-backup.json"',
            'Cache-Control': 'private, no-store',
          },
        },
      );
    }
    const focus = q.get('focus') || 'siti',
      ref = q.get('ref') || 'siti',
      depth = Math.max(1, Math.min(6, Number(q.get('depth')) || 2)),
      mode = q.get('mode') || 'all';
    const extra = (q.get('path') || '').split(',').slice(0, 100);
    const branch = q.get('branch');
    if (branch && !(f.branches || []).some((item) => item.id === branch))
      throw new HttpError(404, 'Cabang keluarga tidak ditemukan.');
    const key = JSON.stringify([
      ref,
      mode,
      mode === 'all' ? null : focus,
      mode === 'all' ? null : depth,
      extra,
      branch,
    ]);
    const graph = await timed('graph', async () =>
      cachedGraph(f, key, () => {
        const { ids, truncated } = visiblePeople(f, focus, mode, depth, extra),
          kinship = new Kinship(f);
        if (branch)
          for (const id of ids) if (!byId.get(id)?.branchIds?.includes(branch)) ids.delete(id);
        return {
          people: active
            .filter((p) => ids.has(p.id))
            .map((p) => {
              const r = kinship.relate(ref, p.id);
              return {
                ...summary(p),
                generation: p.id === ref ? 'Orang acuan' : r.label,
                level: r.level,
                levels: r.levels,
              };
            }),
          parents: f.parents.filter((e) => ids.has(e.parent) && ids.has(e.child)),
          partners: f.partners.filter((e) => ids.has(e.a) && ids.has(e.b)),
          count: active.length,
          shown: ids.size,
          truncated,
          revision: f.revision,
        };
      }),
    );
    return new Response(graph, {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    return errorResponse(e);
  }
});
