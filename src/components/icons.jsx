/**
 * Small inline SVG icons.
 */
/** Rounded 24×24 glyphs used across the UI. */
export function Icon({ name, size, color }) {
  const stroke = {
    stroke: color,
    strokeWidth: 2,
    fill: "none",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  const glyphs = {
    globe: (
      <>
        <circle cx={12} cy={12} r={9} style={stroke} />
        <ellipse
          cx={12}
          cy={12}
          rx={4}
          ry={9}
          style={{
            ...stroke,
            strokeWidth: 1.7,
          }}
        />
        <path
          d="M3 12h18"
          style={{
            ...stroke,
            strokeWidth: 1.7,
          }}
        />
      </>
    ),
    flame: (
      <path
        d="M12 2C13.5 5 17 7.5 17 12.5A5 5 0 0 1 7 12.5C7 10.5 8.2 9 9.2 7.8C9.6 9.3 10.4 10.2 11.4 10.4C10.6 7.8 11 5 12 2Z"
        fill={color}
      />
    ),
    target: (
      <>
        <circle cx={12} cy={12} r={8.5} style={stroke} />
        <circle cx={12} cy={12} r={4.5} style={stroke} />
        <circle cx={12} cy={12} r={1.4} fill={color} />
      </>
    ),
    moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z" fill={color} />,
    sun: (
      <>
        <circle cx={12} cy={12} r={4.2} fill={color} />
        <path
          d="M12 2.5v3 M12 18.5v3 M2.5 12h3 M18.5 12h3 M5.3 5.3l2.1 2.1 M16.6 16.6l2.1 2.1 M18.7 5.3l-2.1 2.1 M7.4 16.6l-2.1 2.1"
          style={stroke}
        />
      </>
    ),
    half: (
      <>
        <circle cx={12} cy={12} r={8.5} style={stroke} />
        <path d="M12 3.5A8.5 8.5 0 0 1 12 20.5Z" fill={color} />
      </>
    ),
    compass: (
      <>
        <circle cx={12} cy={12} r={9} style={stroke} />
        <polygon points="15.5,8.5 13.2,13.2 8.5,15.5 10.8,10.8" fill={color} />
      </>
    ),
    map: (
      <>
        <path d="M3 5.5l6-2.5 6 2.5 6-2.5v15.5l-6 2.5-6-2.5-6 2.5Z" style={stroke} />
        <path
          d="M9 3v15.5 M15 5.5V21"
          style={{
            ...stroke,
            strokeWidth: 1.7,
          }}
        />
      </>
    ),
    calendar: (
      <>
        <rect x={3.5} y={5} width={17} height={15.5} rx={3} style={stroke} />
        <path d="M8 2.5V7 M16 2.5V7 M3.5 10.5h17" style={stroke} />
      </>
    ),
    trophy: (
      <>
        <path d="M8 4h8v6a4 4 0 0 1-8 0Z" style={stroke} />
        <path
          d="M8 6H5a3 3 0 0 0 3.5 4 M16 6h3a3 3 0 0 1-3.5 4"
          style={{
            ...stroke,
            strokeWidth: 1.7,
          }}
        />
        <path d="M12 14v6 M8 20h8" style={stroke} />
      </>
    ),
    star: (
      <polygon
        points="12,2.5 14.9,8.6 21.5,9.5 16.7,14.1 17.9,20.7 12,17.5 6.1,20.7 7.3,14.1 2.5,9.5 9.1,8.6"
        fill={color}
      />
    ),
    flag: (
      <>
        <path
          d="M5.5 2.5V21.5"
          style={{
            ...stroke,
            strokeWidth: 2.4,
          }}
        />
        <path
          d="M5.5 4C8 3 10 5 12.5 4C15 3 17 5 19.5 4V13C17 14 15 12 12.5 13C10 14 8 12 5.5 13Z"
          fill={color}
        />
      </>
    ),
    check: (
      <>
        <circle cx={12} cy={12} r={9} style={stroke} />
        <path
          d="M8 12.5l2.8 2.8L16.5 9.5"
          style={{
            ...stroke,
            strokeWidth: 2.4,
          }}
        />
      </>
    ),
    frown: (
      <>
        <circle cx={12} cy={12} r={9} style={stroke} />
        <circle cx={9} cy={10} r={1.3} fill={color} />
        <circle cx={15} cy={10} r={1.3} fill={color} />
        <path d="M8.5 16.5c1-1.6 2.2-2.4 3.5-2.4s2.5.8 3.5 2.4" style={stroke} />
      </>
    ),
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      {glyphs[name]}
    </svg>
  );
}

/** Light-bulb glyph for hints. */
export const BulbIcon = ({ size, color }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      style={{
        flexShrink: 0,
      }}
    >
      <path
        d="M7 .8 A4.6 4.6 0 0 0 4.4 9.2 L4.6 10.4 H9.4 L9.6 9.2 A4.6 4.6 0 0 0 7 .8 Z"
        fill={color}
      />
      <path
        d="M5 12 H9 M5.8 13.6 H8.2"
        stroke={color}
        style={{
          strokeWidth: 1.4,
          strokeLinecap: "round",
        }}
        fill="none"
      />
    </svg>
  );
};

export const PlayIcon = ({ size, color: fill }) => {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16">
      <path d="M4 2.5 L13 8 L4 13.5 Z" fill={fill} />
    </svg>
  );
};

export const BackIcon = ({ color: stroke }) => {
  return (
    <svg width={18} height={18}>
      <path
        d="M11.5 3.5 L5.5 9 L11.5 14.5"
        fill="none"
        stroke={stroke}
        style={{
          strokeWidth: 2.4,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }}
      />
    </svg>
  );
};
