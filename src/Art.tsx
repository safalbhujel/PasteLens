export function Art() {
  return (
    <svg
      viewBox="0 0 184 136"
      className="empty-art"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M24 77h12m-6-6v12m111-54h14m-7-7v14M24 42v4m127 66v5"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".55"
      />
      <circle cx="50" cy="112" r="2" fill="var(--accent)" opacity=".5" />
      <circle cx="131" cy="17" r="2" fill="var(--accent)" opacity=".45" />
      <g transform="rotate(-12 89 64)">
        <rect
          x="48"
          y="29"
          width="83"
          height="73"
          rx="13"
          fill="var(--art-back)"
          stroke="var(--art-line)"
          strokeWidth="1.35"
        />
        <rect
          x="59"
          y="41"
          width="60"
          height="48"
          rx="7"
          stroke="var(--art-line)"
          strokeDasharray="3 4"
        />
      </g>
      <g transform="rotate(8 103 72)">
        <rect
          x="65"
          y="34"
          width="83"
          height="76"
          rx="13"
          fill="var(--art-card)"
          stroke="var(--art-line)"
          strokeWidth="1.5"
        />
        <path
          d="M92 36v-2a7 7 0 0 1 7-7h15a7 7 0 0 1 7 7v2"
          stroke="var(--art-highlight)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <rect
          x="76"
          y="47"
          width="60"
          height="49"
          rx="7"
          fill="var(--art-inset)"
          stroke="var(--art-highlight)"
          strokeWidth="1.35"
        />
        <path
          d="m77 82 13-14a4 4 0 0 1 6 0l7 8 6-7a4 4 0 0 1 6 0l20 21m-40-9 8-5"
          stroke="var(--art-highlight)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="121"
          cy="59"
          r="4.7"
          fill="var(--art-highlight)"
          opacity=".85"
        />
      </g>
      <rect
        x="121"
        y="91"
        width="36"
        height="34"
        rx="9"
        fill="var(--accent)"
        stroke="var(--art-edge)"
        strokeWidth="2"
      />
      <path
        d="M139 100v16m-8-8h16"
        stroke="#17112d"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
