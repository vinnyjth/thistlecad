import { WHEEL_SIZES } from '../core/defaults';
import type { FrameParams, TubeColorKey } from '../core/types';
import { useStore } from '../state/store';
import { DropoutEditor } from './DropoutEditor';
import { NumberInput } from './NumberInput';
import { StayEditor } from './StayEditor';

type Setter = (p: FrameParams, v: number) => FrameParams;

export function ParamPanel() {
  const params = useStore((s) => s.params);
  const setParams = useStore((s) => s.setParams);
  const commitEdits = useStore((s) => s.commitEdits);

  const num = (
    label: string,
    value: number,
    set: Setter,
    opts: { unit?: string; step?: number; min?: number; max?: number } = {},
  ) => (
    <NumberInput
      key={label}
      label={label}
      value={value}
      onChange={(v) => setParams((p) => set(p, v), label)}
      onCommit={commitEdits}
      min={opts.min ?? 0}
      {...opts}
    />
  );

  const color = (label: string, key: TubeColorKey) => (
    <label className="color-field" key={key}>
      <input
        type="color"
        value={params.colors[key]}
        onChange={(e) =>
          setParams((p) => ({ ...p, colors: { ...p.colors, [key]: e.target.value } }), `color:${key}`)
        }
        onBlur={commitEdits}
      />
      <span>{label}</span>
    </label>
  );

  const wheelSelect = (which: 'frontWheel' | 'rearWheel', label: string) => {
    const w = params[which];
    const known = WHEEL_SIZES.some((s) => s.bsd === w.bsd);
    return (
      <div className="wheel-row" key={which}>
        <label className="select-field">
          <span>{label}</span>
          <select
            value={w.bsd}
            onChange={(e) =>
              setParams(
                (p) => ({ ...p, [which]: { ...p[which], bsd: Number(e.target.value) } }),
                undefined,
              )
            }
          >
            {WHEEL_SIZES.map((s) => (
              <option key={s.bsd} value={s.bsd}>
                {s.label}
              </option>
            ))}
            {!known && <option value={w.bsd}>custom ({w.bsd})</option>}
          </select>
        </label>
        {num(`${label} tire`, w.tireWidth, (p, v) => ({ ...p, [which]: { ...p[which], tireWidth: v } }), {
          min: 18,
          max: 90,
        })}
      </div>
    );
  };

  return (
    <div className="param-panel">
      <details open>
        <summary>Fit geometry</summary>
        {num('Stack', params.stack, (p, v) => ({ ...p, stack: v }), { min: 350, max: 900 })}
        {num('Reach', params.reach, (p, v) => ({ ...p, reach: v }), { min: 250, max: 650 })}
        {num('Head tube angle', params.headTubeAngle, (p, v) => ({ ...p, headTubeAngle: v }), {
          unit: '°', step: 0.25, min: 55, max: 85,
        })}
        {num('Seat tube angle', params.seatTubeAngle, (p, v) => ({ ...p, seatTubeAngle: v }), {
          unit: '°', step: 0.25, min: 60, max: 85,
        })}
        {num('Head tube length', params.headTubeLength, (p, v) => ({ ...p, headTubeLength: v }), {
          min: 60, max: 400,
        })}
        {num('Seat tube length', params.seatTubeLength, (p, v) => ({ ...p, seatTubeLength: v }), {
          min: 200, max: 750,
        })}
        {num('Chainstay length', params.chainstayLength, (p, v) => ({ ...p, chainstayLength: v }), {
          min: 300, max: 600,
        })}
        {num('BB drop', params.bbDrop, (p, v) => ({ ...p, bbDrop: v }), { min: 0, max: 130 })}
      </details>

      <details open>
        <summary>Fork &amp; headset</summary>
        {num('Axle to crown', params.forkAxleToCrown, (p, v) => ({ ...p, forkAxleToCrown: v }), {
          min: 250, max: 700,
        })}
        {num('Fork offset', params.forkOffset, (p, v) => ({ ...p, forkOffset: v }), { min: 20, max: 90 })}
        {num('Lower headset', params.lowerHeadsetStack, (p, v) => ({ ...p, lowerHeadsetStack: v }), {
          min: 0, max: 40,
        })}
      </details>

      <details open>
        <summary>Wheels &amp; rear end</summary>
        {wheelSelect('frontWheel', 'Front')}
        {wheelSelect('rearWheel', 'Rear')}
        {num('Rear spacing (OLD)', params.rearSpacing, (p, v) => ({ ...p, rearSpacing: v }), {
          min: 110, max: 160,
        })}
      </details>

      <details open>
        <summary>Tubes &amp; placement</summary>
        <div className="sub">Head tube</div>
        {num('HT diameter', params.headTube.diameter, (p, v) => ({ ...p, headTube: { ...p.headTube, diameter: v } }), { step: 0.1, min: 25, max: 70 })}

        <div className="sub">Top tube</div>
        {num('TT diameter', params.topTube.diameter, (p, v) => ({ ...p, topTube: { ...p.topTube, diameter: v } }), { step: 0.1, min: 15, max: 50 })}
        {num('TT ↓ from HT top', params.topTube.htOffset, (p, v) => ({ ...p, topTube: { ...p.topTube, htOffset: v } }), { max: 300 })}
        {num('TT ↓ from ST top', params.topTube.stOffset, (p, v) => ({ ...p, topTube: { ...p.topTube, stOffset: v } }), { max: 400 })}
        {num('TT wall', params.topTube.wallThickness, (p, v) => ({ ...p, topTube: { ...p.topTube, wallThickness: v } }), { step: 0.1, min: 0.4, max: 3 })}

        <div className="sub">Down tube</div>
        {num('DT diameter', params.downTube.diameter, (p, v) => ({ ...p, downTube: { ...p.downTube, diameter: v } }), { step: 0.1, min: 20, max: 60 })}
        {num('DT ↑ from HT bottom', params.downTube.htOffset, (p, v) => ({ ...p, downTube: { ...p.downTube, htOffset: v } }), { max: 300 })}
        {num('DT aim → BB x', params.downTube.bbOffsetX, (p, v) => ({ ...p, downTube: { ...p.downTube, bbOffsetX: v } }), { min: -30, max: 30 })}
        {num('DT aim → BB y', params.downTube.bbOffsetY, (p, v) => ({ ...p, downTube: { ...p.downTube, bbOffsetY: v } }), { min: -30, max: 30 })}
        {num('DT wall', params.downTube.wallThickness, (p, v) => ({ ...p, downTube: { ...p.downTube, wallThickness: v } }), { step: 0.1, min: 0.4, max: 3 })}

        <div className="sub">Seat tube</div>
        {num('ST diameter', params.seatTube.diameter, (p, v) => ({ ...p, seatTube: { ...p.seatTube, diameter: v } }), { step: 0.1, min: 20, max: 45 })}
        {num('ST wall', params.seatTube.wallThickness, (p, v) => ({ ...p, seatTube: { ...p.seatTube, wallThickness: v } }), { step: 0.1, min: 0.4, max: 3 })}

        <div className="sub">BB shell</div>
        {num('Shell diameter', params.bbShell.diameter, (p, v) => ({ ...p, bbShell: { ...p.bbShell, diameter: v } }), { step: 0.1, min: 30, max: 60 })}
        {num('Shell width', params.bbShell.width, (p, v) => ({ ...p, bbShell: { ...p.bbShell, width: v } }), { min: 60, max: 100 })}

      </details>

      <details open>
        <summary>Stays</summary>
        <StayEditor stayKey="chainstay" label="Chainstays" />
        {num('CS offset at BB', params.chainstay.bbLateralOffset, (p, v) => ({ ...p, chainstay: { ...p.chainstay, bbLateralOffset: v } }), { min: 10, max: 60 })}
        <StayEditor stayKey="seatstay" label="Seatstays" />
        {num('SS ↓ from ST top', params.seatstay.stOffset, (p, v) => ({ ...p, seatstay: { ...p.seatstay, stOffset: v } }), { max: 300 })}
        {num('SS offset at ST', params.seatstay.stLateralOffset, (p, v) => ({ ...p, seatstay: { ...p.seatstay, stLateralOffset: v } }), { min: 5, max: 50 })}
      </details>

      <DropoutEditor />

      <details open>
        <summary>Colors</summary>
        <div className="color-grid">
          {color('Head tube', 'headTube')}
          {color('Top tube', 'topTube')}
          {color('Down tube', 'downTube')}
          {color('Seat tube', 'seatTube')}
          {color('Chainstays', 'chainstay')}
          {color('Seatstays', 'seatstay')}
          {color('Fork', 'fork')}
          {color('Background', 'background')}
        </div>
        <label className="color-field paint-all">
          <input
            type="color"
            value={params.colors.topTube}
            onChange={(e) =>
              setParams(
                (p) => ({
                  ...p,
                  colors: {
                    ...p.colors,
                    headTube: e.target.value,
                    topTube: e.target.value,
                    downTube: e.target.value,
                    seatTube: e.target.value,
                  },
                }),
                'color:all',
              )
            }
            onBlur={commitEdits}
          />
          <span>Paint whole front triangle</span>
        </label>
      </details>
    </div>
  );
}
