interface StkLogoProps {
  size?: number;
}

export function StkLogo({ size = 16 }: StkLogoProps) {
  return (
    <div className="flex items-center select-none" aria-label="STK">
      <svg
        height={size}
        viewBox="0 0 138 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="STK"
        className="block w-auto"
      >
        {/* S — wide geometric uppercase stroke */}
        <path
          d="M34 5.5H13C8.6 5.5 5.8 7.5 5.8 10.3C5.8 13.1 8.4 14.9 12.8 14.9H25.2C29.8 14.9 32.8 16.8 32.8 19.7C32.8 22.6 29.8 24.5 25.2 24.5H5.5"
          stroke="#F5F5F5"
          strokeWidth="5.2"
          strokeLinecap="butt"
          strokeLinejoin="round"
        />
        {/* T — wide flat crossbar + centered vertical stem */}
        <path
          d="M39 5.5H71M55 5.5V27"
          stroke="#F5F5F5"
          strokeWidth="5.2"
          strokeLinecap="butt"
        />
        {/* K — vertical stem + sharp angular chevron arms */}
        <path
          d="M78 3V27"
          stroke="#F5F5F5"
          strokeWidth="5.2"
          strokeLinecap="butt"
        />
        <path
          d="M99 4.5L81.5 15L100 25.5"
          stroke="#F5F5F5"
          strokeWidth="5.2"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
        {/* Electric Cyan sharp checkmark — no box or circle */}
        <path
          d="M107.5 15.8L116 24.2L133.5 6.2"
          stroke="#00E5FF"
          strokeWidth="5.4"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
      </svg>
    </div>
  );
}
