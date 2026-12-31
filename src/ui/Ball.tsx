export function Ball({
  n,
  variant = 'plain',
}: {
  n: number;
  variant?: 'win' | 'additional' | 'plain';
}): React.JSX.Element {
  return (
    <span className={`ball ball--${variant}`}>
      {variant === 'additional' && <span className="visually-hidden">Additional number </span>}
      {n}
    </span>
  );
}
