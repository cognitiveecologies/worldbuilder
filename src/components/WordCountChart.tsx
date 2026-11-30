import { computeTotalOverTime } from '../lib/wordCountChart.ts';
import type { WordCountSample } from '../../shared/types.ts';

interface WordCountChartProps {
  samples: WordCountSample[];
  goal: number | null;
}

const WIDTH = 640;
const HEIGHT = 160;
const PAD_LEFT = 48;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;

/**
 * A hand-rolled SVG line chart — no charting library, matching how the rest
 * of the app builds visuals (GraphPage's own force layout, the timeline's
 * own axis). Goal, if set, draws as a dashed horizontal reference line; War
 * and Peace / In Search of Lost Time are shown as text callouts rather than
 * chart lines, since their scale (587k / 1.27M words) would flatten a
 * typical in-progress total into an unreadable sliver at the bottom of the
 * same axis.
 */
export function WordCountChart({ samples, goal }: WordCountChartProps) {
  const points = computeTotalOverTime(samples);

  if (points.length === 0) {
    return <p className="panel__empty">No word-count history yet — add a doc and it'll start tracking from here.</p>;
  }

  const times = points.map((p) => new Date(p.countedAt).getTime());
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const timeSpan = Math.max(maxTime - minTime, 1);

  const maxTotal = Math.max(...points.map((p) => p.total), goal ?? 0);
  const yMax = maxTotal * 1.1 || 1;

  const plotWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;

  function x(time: number): number {
    return PAD_LEFT + ((time - minTime) / timeSpan) * plotWidth;
  }
  function y(total: number): number {
    return PAD_TOP + plotHeight - (total / yMax) * plotHeight;
  }

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(new Date(p.countedAt).getTime())} ${y(p.total)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="wc-chart" role="img" aria-label="Word count over time">
      <line x1={PAD_LEFT} y1={PAD_TOP} x2={PAD_LEFT} y2={PAD_TOP + plotHeight} className="wc-chart__axis" />
      <line x1={PAD_LEFT} y1={PAD_TOP + plotHeight} x2={WIDTH - PAD_RIGHT} y2={PAD_TOP + plotHeight} className="wc-chart__axis" />

      {goal !== null && goal <= yMax && (
        <>
          <line x1={PAD_LEFT} y1={y(goal)} x2={WIDTH - PAD_RIGHT} y2={y(goal)} className="wc-chart__goal-line" />
          <text x={WIDTH - PAD_RIGHT} y={y(goal) - 4} textAnchor="end" className="wc-chart__goal-label">
            goal: {goal.toLocaleString()}
          </text>
        </>
      )}

      <text x={PAD_LEFT - 6} y={PAD_TOP + 4} textAnchor="end" className="wc-chart__tick">{Math.round(yMax).toLocaleString()}</text>
      <text x={PAD_LEFT - 6} y={PAD_TOP + plotHeight} textAnchor="end" className="wc-chart__tick">0</text>

      <path d={path} className="wc-chart__line" fill="none" />
      {points.map((p, i) => (
        <circle key={i} cx={x(new Date(p.countedAt).getTime())} cy={y(p.total)} r={2.5} className="wc-chart__dot" />
      ))}

      <text x={x(times[0])} y={HEIGHT - 6} textAnchor="start" className="wc-chart__tick">
        {new Date(points[0].countedAt).toLocaleDateString()}
      </text>
      <text x={x(times[times.length - 1])} y={HEIGHT - 6} textAnchor="end" className="wc-chart__tick">
        {new Date(last.countedAt).toLocaleDateString()}
      </text>
    </svg>
  );
}
