// Ikony kreską (24×24, obrys w kolorze tekstu).
import type { ReactNode } from 'react';

function Ico({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const IconPlus = (p: { size?: number }) => (
  <Ico {...p}>
    <path d="M12 5v14M5 12h14" />
  </Ico>
);
export const IconCart = (p: { size?: number }) => (
  <Ico {...p}>
    <path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.1" />
    <circle cx="9.5" cy="19.5" r="1.3" />
    <circle cx="17" cy="19.5" r="1.3" />
  </Ico>
);
export const IconPlan = (p: { size?: number }) => (
  <Ico {...p}>
    <rect x="3.5" y="4" width="5" height="16" rx="1.2" />
    <rect x="10.5" y="4" width="5" height="11" rx="1.2" />
    <rect x="17.5" y="4" width="3" height="7" rx="1" />
  </Ico>
);
export const IconPrint = (p: { size?: number }) => (
  <Ico {...p}>
    <path d="M7 8V3.5h10V8" />
    <rect x="3.5" y="8" width="17" height="8.5" rx="1.8" />
    <path d="M7 13.5h10V20.5H7z" />
  </Ico>
);
export const IconCheckList = (p: { size?: number }) => (
  <Ico {...p}>
    <path d="m4 6.5 1.6 1.6L8.5 5" />
    <path d="m4 12.5 1.6 1.6 2.9-3.1" />
    <path d="M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5" />
    <path d="M4.5 18.5h3" />
  </Ico>
);
export const IconNote = (p: { size?: number }) => (
  <Ico {...p}>
    <path d="M14.5 4.5 19.5 9.5 9 20H4v-5z" />
    <path d="m12.5 6.5 5 5" />
  </Ico>
);
export const IconKeyboard = (p: { size?: number }) => (
  <Ico {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
  </Ico>
);
