export type Bar = {
  key: string | number;
  /** Text to the left of the bar. */
  name: string;
  value: number;
  /** Text to the right of the bar. */
  display: string;
  /** What a screen reader hears for the whole row. */
  label: string;
};

/** Horizontal bars, scaled to the largest value. */
export function BarList({
  title,
  bars,
}: {
  title: string;
  bars: Bar[];
}): React.JSX.Element {
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ol className="bars" role="list" aria-label={title}>
      {bars.map((bar) => (
        <li key={bar.key}>
          <span className="bar-row" role="img" aria-label={bar.label}>
            <span className="bar-name">{bar.name}</span>
            <span className="bar-track">
              <span className="bar-fill" style={{ width: `${(bar.value / max) * 100}%` }} />
            </span>
            <span className="bar-value">{bar.display}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
