import { Choice } from './Choice.tsx'
import { AXES, type UpAxis } from './market.ts'

type Props = { axis: UpAxis; has: (axis: UpAxis) => boolean; onPick: (axis: UpAxis) => void }

/** Picks the change that goes up the map. */
export const AxisChoice = ({ axis, has, onPick }: Props) => (
  <Choice
    name="up"
    legend="Up axis"
    mark="Up ↑"
    value={axis}
    onPick={onPick}
    options={(Object.keys(AXES) as UpAxis[]).map((value) => ({
      value,
      label: AXES[value].label,
      disabled: !has(value),
      title: has(value) ? undefined : 'This pass has no figures for this axis.',
    }))}
  />
)
