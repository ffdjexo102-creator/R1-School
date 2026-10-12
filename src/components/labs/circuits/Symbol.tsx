import type { ComponentType } from "@/lib/labs/circuits/types";

export function Symbol({
  type,
  closed = false,
  rotation = 0,
  active = false,
  power = 0,
}: {
  type: ComponentType;
  closed?: boolean;
  rotation?: number;
  active?: boolean;
  power?: number;
}) {
  const bulbGlowOpacity = active || power > 0.001 ? Math.min(0.7, 0.2 + Math.sqrt(Math.max(0, power)) * 0.3) : 0;
  return (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {type !== "ground" && <path d="M-40 0H-24 M24 0H40" />}
      {type === "resistor" && (
        <path d="M-24 0l4 -9 8 18 8 -18 8 18 8 -18 8 18 4 -9" />
      )}
      {type === "bulb" && (
        <>
          {bulbGlowOpacity > 0 && (
            <circle
              r="28"
              fill="#facc15"
              fillOpacity={bulbGlowOpacity}
              stroke="#eab308"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}
          <circle r="18" fill={bulbGlowOpacity > 0 ? "#fef08a" : "none"} />
          <path d="M-10 -10L10 10 M-10 10L10 -10" stroke={bulbGlowOpacity > 0 ? "#854d0e" : "currentColor"} />
        </>
      )}
      {type === "battery" && (
        <>
          <path d="M-24 0H-10 M10 0H24" />
          <path d="M-10 -18V18 M-2 -10V10 M6 -18V18 M14 -10V10" />
          <g transform={`translate(-18 -14) rotate(${-rotation})`}>
            <text
              textAnchor="middle"
              fontSize="12"
              fontWeight="bold"
              stroke="none"
              fill="currentColor"
            >
              +
            </text>
          </g>
          <g transform={`translate(22 -14) rotate(${-rotation})`}>
            <text
              textAnchor="middle"
              fontSize="12"
              fontWeight="bold"
              stroke="none"
              fill="currentColor"
            >
              -
            </text>
          </g>
        </>
      )}
      {type === "led" && (
        <>
          {active && (
            <circle
              r="24"
              fill="#22c55e"
              fillOpacity="0.25"
              stroke="#16a34a"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}
          <path d="M-24 0H-14 M-14 -15L14 0 -14 15Z M14 -16V16 M14 0H24" />
          {/* Light emission rays */}
          <path d="M2 -14L12 -24 M7 -24L12 -24L12 -19" strokeWidth="1.5" />
          <path d="M9 -7L19 -17 M14 -17L19 -17L19 -12" strokeWidth="1.5" />
          <text x="-19" y="27" className="symbol-small">
            A
          </text>
          <text x="13" y="27" className="symbol-small">
            K
          </text>
        </>
      )}
      {type === "ammeter" && (
        <>
          <circle r="20" fill="var(--color-bg-subtle, transparent)" />
          <text
            x="0"
            y="6"
            textAnchor="middle"
            fontSize="15"
            fontWeight="bold"
            stroke="none"
            fill="currentColor"
          >
            A
          </text>
        </>
      )}
      {type === "voltmeter" && (
        <>
          <circle r="20" fill="var(--color-bg-subtle, transparent)" />
          <text
            x="0"
            y="6"
            textAnchor="middle"
            fontSize="15"
            fontWeight="bold"
            stroke="none"
            fill="currentColor"
          >
            V
          </text>
        </>
      )}
      {type === "capacitor" && (
        <>
          <path d="M-24 0H-5 M5 0H24 M-5 -17V17 M5 -17V17" />
        </>
      )}
      {type === "inductor" && (
        <path d="M-24 0c0 -18 12 -18 12 0c0 -18 12 -18 12 0c0 -18 12 -18 12 0c0 -18 12 -18 12 0" />
      )}
      {type === "diode" && (
        <>
          <path d="M-24 0H-14 M-14 -15L14 0 -14 15Z M14 -16V16 M14 0H24" />
          <text x="-19" y="27" className="symbol-small">
            A
          </text>
          <text x="13" y="27" className="symbol-small">
            K
          </text>
        </>
      )}
      {(type === "voltage" || type === "current") && (
        <>
          <circle r="24" />
          {type === "voltage" ? (
            <>
              <g transform={`translate(-10 0) rotate(${-rotation})`}>
                <path d="M-5 0H5 M0 -5V5" />
              </g>
              <g transform={`translate(12 0) rotate(${-rotation})`}>
                <path d="M-5 0H5" />
              </g>
            </>
          ) : (
            <path d="M-14 0H14 M7 -6L14 0 7 6" />
          )}
        </>
      )}
      {type === "switch" && (
        <>
          <circle cx="-20" r="3" />
          <circle cx="20" r="3" />
          <path d={`M-17 0L17 ${closed ? 0 : -17} M-24 0H-23 M23 0H24`} />
        </>
      )}
      {type === "ground" && <path d="M0 0V13 M-17 13H17 M-11 19H11 M-5 25H5" />}
    </g>
  );
}
