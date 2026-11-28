export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#0b6b57" />
      <circle cx="12.5" cy="16" r="6" fill="#ffffff" />
      <circle cx="20" cy="16" r="6" fill="#ffffff" opacity="0.72" />
    </svg>
  );
}
