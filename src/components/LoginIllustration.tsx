const members = [
  { initials: 'HW', x: 120, y: 1 },
  { initials: 'AM', x: 239, y: 1 },
  { initials: 'RW', x: 55, y: 101 },
  { initials: 'SW', x: 308, y: 101 },
  { initials: 'SN', x: 1, y: 201 },
  { initials: 'AP', x: 109, y: 201 },
  { initials: 'NA', x: 308, y: 201 },
];

/** A wireframe family tree. Decorative only. */
export default function LoginIllustration() {
  return (
    <svg className="login-illustration" viewBox="0 0 406 264" aria-hidden="true">
      <path
        className="illustration-lines"
        d="M217 32 H239 M228 32 V82 M103.5 101 V82 H356.5 V101 M103.5 163 V182 M49.5 201 V182 H157.5 V201 M356.5 163 V201"
      />
      {members.map(({ initials, x, y }) => (
        <g key={initials} className="illustration-card" transform={`translate(${x} ${y})`}>
          <rect className="illustration-frame" width="97" height="62" rx="6" />
          <circle cx="32" cy="31" r="17" />
          <text x="32" y="35" textAnchor="middle">
            {initials}
          </text>
          <rect className="illustration-bar" x="58" y="29" width="24" height="4" rx="1" />
        </g>
      ))}
    </svg>
  );
}
