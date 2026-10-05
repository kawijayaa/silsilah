import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('public', { recursive: true });
copyFileSync('node_modules/elkjs/lib/elk-worker.min.js', 'public/elk-worker.min.js');
