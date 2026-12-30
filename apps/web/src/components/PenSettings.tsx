import { LocateFixed } from 'lucide-react';
import { BLADE_ANGLE_STEPS, type PenProfile, type PlotPass } from '@plotter/core';
import { isColourVariant } from '@plotter/algorithms';
import { NumberInput } from './NumberInput';
import { aligned, PassPlacement } from './PassPlacement';

interface PenSettingsProps {
  algorithmId: string;
  pass: PlotPass;
  pen: PenProfile;
  updatePass: (id: string, patch: Partial<PlotPass>) => void;
  updatePen: (id: string, patch: Partial<PenProfile>) => void;
  onCapturePaintWell: (penId: string, passName: string) => void;
}

export function PenSettings({ algorithmId, pass, pen, updatePass, updatePen, onCapturePaintWell }: PenSettingsProps) {
  return (
    <>
      <label>
        Pass name
        <input value={pass.name} onChange={(event) => updatePass(pass.id, { name: event.target.value })} />
      </label>
      {algorithmId === 'mcp' && (pen.mediaType ?? 'pen') === 'pen' && <label>Solid fill
        <select value={pass.loopFill ? 'loops' : 'lines'} onChange={e => updatePass(pass.id, { loopFill: e.target.value === 'loops' })}>
          <option value="lines">Straight lines</option>
          <option value="loops">Overlapping loops</option>
        </select>
      </label>}
      {algorithmId === 'mcp' && <label>Path order
        <select value={pass.pathOrder ?? 'optimise'} onChange={event => updatePass(pass.id, { pathOrder: event.target.value as PlotPass['pathOrder'] })}>
          <option value="optimise">Minimise travel</option>
          <option value="asDrawn">As drawn</option>
        </select>
      </label>}
      {isColourVariant(algorithmId) && pass.id.startsWith('colour-pass-') && (
        <details>
          <summary>Rotate, scale and offset</summary>
          <div className="stack">
            <PassPlacement
              name={pass.name}
              value={pass.rasterTransform ?? aligned}
              change={(patch) => updatePass(pass.id, { rasterTransform: { ...aligned, ...pass.rasterTransform, ...patch } })}
            />
            <button className="button quiet" onClick={() => updatePass(pass.id, { rasterTransform: undefined })}>
              Reset position
            </button>
          </div>
        </details>
      )}
      <label>
        Media type
        <select
          value={pen.mediaType ?? 'pen'}
          onChange={(event) => {
            const mediaType = event.target.value as PenProfile['mediaType'];
            updatePen(
              pen.id,
              mediaType === 'paint'
                ? {
                    mediaType,
                    paintReloadDistanceMm: pen.paintReloadDistanceMm ?? 150,
                    paintDipDwellSeconds: pen.paintDipDwellSeconds ?? 0.5,
                    paintUsePressure: pen.paintUsePressure ?? true,
                    paintMaxPressureZ: pen.paintMaxPressureZ ?? pen.zDown - 1,
                  }
                : mediaType === 'blade'
                  ? { mediaType, bladeAngleStep: pen.bladeAngleStep ?? 15 }
                  : mediaType === 'rotary'
                    ? {
                        mediaType,
                        rotaryControl: pen.rotaryControl ?? 'manual',
                        rotaryRpm: pen.rotaryRpm ?? 12000,
                        rotarySpinupSeconds: pen.rotarySpinupSeconds ?? 2,
                      }
                    : { mediaType }
            );
          }}
        >
          <option value="pen">Pen</option>
          <option value="paint">Paint / brush</option>
          <option value="blade">Fixed straight blade</option>
          <option value="rotary">Rotary engraver</option>
        </select>
      </label>
      <div className="pen-name">
        <input
          type="color"
          aria-label="Pen colour"
          value={pen.color}
          onChange={(event) => updatePen(pen.id, { color: event.target.value })}
        />
        <input
          aria-label="Pen name"
          value={pen.name}
          onChange={(event) => updatePen(pen.id, { name: event.target.value })}
        />
      </div>
      <div className="field-row compact">
        <label>
          {pen.mediaType === 'paint'
            ? 'Brush width'
            : pen.mediaType === 'blade'
              ? 'Cut width'
              : pen.mediaType === 'rotary'
                ? 'Bit mark width'
                : 'Width'}
          <NumberInput
            min="0.01"
            step="0.05"
            value={pen.widthMm}
            onValueChange={(nextValue) => updatePen(pen.id, { widthMm: Math.max(0.01, nextValue) })}
          />
        </label>
        <label>
          XY feed (mm/min)
          <NumberInput
            min="1"
            step="100"
            value={pen.xyFeed}
            onValueChange={(nextValue) => updatePen(pen.id, { xyFeed: Math.max(1, nextValue) })}
          />
        </label>
      </div>
      <div className="field-row compact">
        <label>
          {pen.mediaType === 'rotary' ? 'Clearance Z' : 'Z up'}
          <NumberInput step="0.1" value={pen.zUp} onValueChange={(nextValue) => updatePen(pen.id, { zUp: nextValue })} />
        </label>
        <label>
          {pen.mediaType === 'paint'
            ? 'Light contact Z'
            : pen.mediaType === 'blade'
              ? 'Cut depth Z'
              : pen.mediaType === 'rotary'
                ? 'Engraving Z'
                : 'Z down'}
          <NumberInput step="0.1" value={pen.zDown} onValueChange={(nextValue) => updatePen(pen.id, { zDown: nextValue })} />
        </label>
      </div>
      <div className="field-row compact">
        <label>
          Z up feed (mm/min)
          <NumberInput
            min="1"
            step="50"
            value={pen.zUpFeed ?? pen.zFeed ?? 600}
            onValueChange={(nextValue) => updatePen(pen.id, { zUpFeed: Math.max(1, nextValue) })}
          />
        </label>
        <label>
          Z down feed (mm/min)
          <NumberInput
            min="1"
            step="50"
            value={pen.zDownFeed ?? pen.zFeed ?? 600}
            onValueChange={(nextValue) => updatePen(pen.id, { zDownFeed: Math.max(1, nextValue) })}
          />
        </label>
      </div>
      {pen.mediaType === 'paint' && (
        <div className="paint-settings">
          <div className="paint-settings-head">
            <div>
              <strong>Paint well</strong>
              <small>Work coordinates used to reload this pass</small>
            </div>
            <button
              className="button quiet compact-button"
              type="button"
              onClick={() => onCapturePaintWell(pen.id, pass.name)}
            >
              <LocateFixed size={14} /> Capture XY
            </button>
          </div>
          <div className="field-row compact">
            <label>
              Well X
              <NumberInput
                step="0.1"
                value={pen.paintWellX ?? ''}
                placeholder="Capture"
                onValueChange={(nextValue) => updatePen(pen.id, { paintWellX: nextValue })}
                onClear={() => updatePen(pen.id, { paintWellX: undefined })}
              />
            </label>
            <label>
              Well Y
              <NumberInput
                step="0.1"
                value={pen.paintWellY ?? ''}
                placeholder="Capture"
                onValueChange={(nextValue) => updatePen(pen.id, { paintWellY: nextValue })}
                onClear={() => updatePen(pen.id, { paintWellY: undefined })}
              />
            </label>
          </div>
          <div className="field-row compact">
            <label>
              Dip Z
              <NumberInput
                step="0.1"
                value={pen.paintWellZ ?? ''}
                placeholder="Required"
                onValueChange={(nextValue) => updatePen(pen.id, { paintWellZ: nextValue })}
                onClear={() => updatePen(pen.id, { paintWellZ: undefined })}
              />
            </label>
            <label>
              Dip dwell (s)
              <NumberInput
                min="0"
                step="0.1"
                value={pen.paintDipDwellSeconds ?? 0.5}
                onValueChange={(nextValue) => updatePen(pen.id, { paintDipDwellSeconds: Math.max(0, nextValue) })}
              />
            </label>
          </div>
          <label>
            Reload every (mm)
            <NumberInput
              min="0"
              step="10"
              value={pen.paintReloadDistanceMm ?? 150}
              onValueChange={(nextValue) => updatePen(pen.id, { paintReloadDistanceMm: Math.max(0, nextValue) })}
            />
            <small>Set to 0 to dip only once at the start of the pass.</small>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={pen.paintUsePressure ?? true}
              onChange={(event) => updatePen(pen.id, { paintUsePressure: event.target.checked })}
            />{' '}
            Variable Z pressure from paint-aware algorithms
          </label>
          {(pen.paintUsePressure ?? true) && (
            <label>
              Full pressure Z
              <NumberInput
                step="0.1"
                value={pen.paintMaxPressureZ ?? pen.zDown - 1}
                onValueChange={(nextValue) => updatePen(pen.id, { paintMaxPressureZ: nextValue })}
              />
            </label>
          )}
        </div>
      )}
      {pen.mediaType === 'blade' && (
        <div className="paint-settings">
          <div className="paint-settings-head">
            <div>
              <strong>Straight-blade indexing</strong>
              <small>Manual positions across a 180° cutting axis</small>
            </div>
          </div>
          <label>
            Direction step (°)
            <select
              value={pen.bladeAngleStep ?? 15}
              onChange={(event) => updatePen(pen.id, { bladeAngleStep: Number(event.target.value) })}
            >
              {BLADE_ANGLE_STEPS.map((step) => (
                <option value={step} key={step}>
                  {step}° · {180 / step} positions
                </option>
              ))}
            </select>
            <small>
              Maximum direction mismatch is about {((pen.bladeAngleStep ?? 15) / 2).toFixed(1)}°. Smaller steps are gentler
              but need more manual rotations.
            </small>
          </label>
          <p className="panel-copy">
            The machine parks and pauses before every direction group. Rotate the blade to the angle in the G-code comment,
            then resume. Curves become short indexed cuts; test shallow cuts first.
          </p>
        </div>
      )}
      {pen.mediaType === 'rotary' && (
        <div className="paint-settings">
          <label>
            Rotary power
            <select
              value={pen.rotaryControl ?? 'manual'}
              onChange={(event) => updatePen(pen.id, { rotaryControl: event.target.value as 'manual' | 'gcode' })}
            >
              <option value="manual">Manual switch with pause</option>
              <option value="gcode">Controller M3 / M5</option>
            </select>
          </label>
          {pen.rotaryControl === 'gcode' && (
            <div className="field-row compact">
              <label>
                Spindle speed (RPM)
                <NumberInput
                  min="1"
                  step="100"
                  value={pen.rotaryRpm ?? 12000}
                  onValueChange={(nextValue) => updatePen(pen.id, { rotaryRpm: nextValue })}
                />
              </label>
              <label>
                Spin-up dwell (s)
                <NumberInput
                  min="0"
                  step="0.5"
                  value={pen.rotarySpinupSeconds ?? 2}
                  onValueChange={(nextValue) => updatePen(pen.id, { rotarySpinupSeconds: nextValue })}
                />
              </label>
            </div>
          )}
          <p className="panel-copy">
            Set Z zero on the tile surface. Test clearance and a shallow cut on scrap of the same material. Controller power
            requires a wired spindle relay or speed controller.
          </p>
        </div>
      )}
    </>
  );
}
