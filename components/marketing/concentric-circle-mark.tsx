// Quiet navy mark for the homepage “What is WTIA?” / 「WTIA是甚麼？」 band only.
// Same proportions as the empty-state rings, redrawn as one instance on the open
// right side. Supporting mark: no wording beside it, and not a second logo.
export function ConcentricCircleMark() {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="31" stroke="#0F4C81" strokeWidth="0.75" />
      <circle cx="32" cy="32" r="19.6" stroke="#0F4C81" strokeWidth="0.75" />
      <circle cx="32" cy="32" r="6.9" fill="#0F4C81" />
    </svg>
  );
}
