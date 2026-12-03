import React, { useState } from 'react';
import { RefractionDiagram } from './RefractionDiagram';
import type { CourseNotebook } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface CourseVisualizerProps {
  course: CourseNotebook;
  angleDeg: number;
  onAngleChange: (deg: number) => void;
}

export function CourseVisualizer({ course, angleDeg, onAngleChange }: CourseVisualizerProps) {
  const { t, isRtl } = useLanguage();
  const [learningRate, setLearningRate] = useState(0.22);
  const [quantumMs, setQuantumMs] = useState(4);
  const [priorPct, setPriorPct] = useState(20);

  if (course.coverType === 'opto' || course.hasRefractionSim) {
    return (
      <RefractionDiagram
        mode="interactive"
        angleDeg={angleDeg}
        onAngleChange={onAngleChange}
      />
    );
  }

  if (course.coverType === 'ml') {
    const points: Array<{ x: number; y: number }> = [];
    let theta = -1.6;
    for (let step = 0; step < 6; step++) {
      const loss = (theta - 2) * (theta - 2);
      const sx = 150 + theta * 32;
      const sy = 148 - Math.min(115, loss * 8.5);
      points.push({ x: sx, y: sy });
      const grad = 2 * (theta - 2);
      theta = theta - learningRate * grad;
    }
    const finalTheta = theta;

    return (
      <div className="flex flex-col sm:flex-row items-center gap-4 w-full">
        <div className="w-full max-w-[300px] rounded-xl border border-[#DCE4DC] bg-[#F7FAF6] overflow-hidden">
          <svg viewBox="0 0 300 170" className="w-full h-40">
            <line x1="24" y1="148" x2="276" y2="148" stroke="#9CA3AF" strokeWidth="1" />
            <line x1="150" y1="18" x2="150" y2="154" stroke="#CBD5E1" strokeDasharray="3 3" strokeWidth="1" />
            <path d="M 40 32 Q 150 264 260 32" fill="none" stroke="#093626" strokeWidth="2" strokeOpacity="0.35" />
            {points.map((pt, idx) => (
              <g key={idx}>
                {idx > 0 && (
                  <line
                    x1={points[idx - 1].x}
                    y1={points[idx - 1].y}
                    x2={pt.x}
                    y2={pt.y}
                    stroke="#65A30D"
                    strokeWidth="1.8"
                    strokeDasharray="3 2"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === points.length - 1 ? 5 : 3.5}
                  fill={idx === points.length - 1 ? '#84CC16' : '#093626'}
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />
              </g>
            ))}
            <text x="16" y="26" fontSize="11" fill="#374151" className="font-math" fontStyle="italic">
              L(θ)
            </text>
            <text x="266" y="162" fontSize="11" fill="#374151" className="font-math" fontStyle="italic">
              θ
            </text>
          </svg>
        </div>

        <div className="flex-1 w-full px-2 py-2 space-y-3 text-start">
          <div className="flex items-center justify-between text-xs font-medium text-[#1F2937]">
            <span>{t('קצב למידה α', 'Learning rate α')}</span>
            <span className="font-mono-num text-[#093626] font-semibold bg-[#E4EDE6] px-2.5 py-0.5 rounded-md">
              {learningRate.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={0.95}
            step={0.05}
            value={learningRate}
            onChange={(e) => setLearningRate(Number(e.target.value))}
            className="ketav-slider w-full"
            aria-label={t('קצב למידה', 'Learning rate')}
          />
          <div className="text-[11px] text-[#4B5E55]">
            {learningRate > 0.78
              ? t(
                  'שים לב: α גבוה גורם לתנודות חריפות סביב המינימום!',
                  'Note: high α causes steep oscillations around the minimum!',
                )
              : t(
                  `לאחר 6 צעדים: θ ≈ ${finalTheta.toFixed(2)} (מינימום יעד: 2.00)`,
                  `After 6 steps: θ ≈ ${finalTheta.toFixed(2)} (target minimum: 2.00)`,
                )}
          </div>
        </div>
      </div>
    );
  }

  if (course.coverType === 'os') {
    const bursts = [
      { id: 'P1', time: 6, color: '#093626' },
      { id: 'P2', time: 4, color: '#65A30D' },
      { id: 'P3', time: 5, color: '#B48A4E' },
    ];
    const rem = bursts.map((b) => ({ ...b }));
    const slices: Array<{ id: string; dur: number; color: string }> = [];
    let guard = 0;
    while (rem.some((r) => r.time > 0) && guard < 30) {
      guard++;
      for (const p of rem) {
        if (p.time <= 0) continue;
        const run = Math.min(quantumMs, p.time);
        slices.push({ id: p.id, dur: run, color: p.color });
        p.time -= run;
      }
    }
    const contextSwitches = Math.max(0, slices.length - 1);

    return (
      <div className="w-full space-y-3 text-start">
        <div className="flex items-center justify-between text-xs font-medium text-[#1F2937]">
          <span>{t('סימולציית Round-Robin · קוונטום זמן q', 'Round-Robin simulation · Time quantum q')}</span>
          <span className="font-mono-num text-[#093626] font-semibold bg-[#E4EDE6] px-2.5 py-0.5 rounded-md">
            {quantumMs} ms · {contextSwitches} {t('החלפות הקשר', 'context switches')}
          </span>
        </div>

        <div className="w-full h-11 rounded-xl border border-[#DCE4DC] bg-[#F7FAF6] p-1.5 flex items-center gap-1 overflow-hidden">
          {slices.map((s, idx) => (
            <div
              key={idx}
              style={{ width: `${(s.dur / 15) * 100}%`, backgroundColor: s.color }}
              className="h-full rounded-md text-white text-[10px] font-mono-num font-semibold flex items-center justify-center truncate"
              title={`${s.id}: ${s.dur}ms`}
            >
              {s.id} ({s.dur})
            </div>
          ))}
        </div>

        <input
          type="range"
          min={1}
          max={8}
          step={1}
          value={quantumMs}
          onChange={(e) => setQuantumMs(Number(e.target.value))}
          className="ketav-slider w-full"
          aria-label={t('קוונטום זמן', 'Time quantum')}
        />
      </div>
    );
  }

  if (course.coverType === 'prob') {
    const pA = priorPct / 100;
    const pBgivenA = 0.85;
    const pBgivenNotA = 0.15;
    const pB = pA * pBgivenA + (1 - pA) * pBgivenNotA;
    const posterior = pB > 0 ? (pA * pBgivenA) / pB : 0;

    return (
      <div className="w-full space-y-3 text-start">
        <div className="flex items-center justify-between text-xs font-medium text-[#1F2937]">
          <span>{t('סימולציית נוסחת בייס · עדכון הסתברות אפריורית', "Bayes' Theorem · Prior probability update")}</span>
          <span className="font-mono-num text-[#093626] font-semibold bg-[#E4EDE6] px-2.5 py-0.5 rounded-md">
            P(A|B) = {(posterior * 100).toFixed(1)}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="bg-[#F7FAF6] rounded-lg border border-[#DCE4DC] p-2">
            <div className="text-[#586A61]">{t('אפריורי P(A)', 'Prior P(A)')}</div>
            <div className="font-mono-num font-bold text-[#093626]">{priorPct}%</div>
          </div>
          <div className="bg-[#E9F2DD] rounded-lg border border-[#C5DCA4] p-2">
            <div className="text-[#586A61]">{t('אפוסטריורי P(A|B)', 'Posterior P(A|B)')}</div>
            <div className="font-mono-num font-bold text-[#093626]">{(posterior * 100).toFixed(1)}%</div>
          </div>
        </div>
        <input
          type="range"
          min={5}
          max={90}
          step={5}
          value={priorPct}
          onChange={(e) => setPriorPct(Number(e.target.value))}
          className="ketav-slider w-full"
          aria-label={t('הסתברות אפריורית', 'Prior probability')}
        />
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-[#F7FAF6] border border-[#DCE4DC] text-start space-y-2">
      <div className="text-xs font-bold text-[#093626]">
        {t('מפת מושגים אינטראקטיבית', 'Interactive concept map')} — {course.title}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 py-2 text-xs">
        <span className="px-3 py-1.5 rounded-xl bg-white border border-[#C5DCA4] font-semibold text-[#093626]">
          {course.handwrittenTitle || course.title}
        </span>
        <span className="text-[#65A30D] font-bold">{isRtl ? '←' : '→'}</span>
        <span className="px-3 py-1.5 rounded-xl bg-[#E9F2DD] border border-[#84CC16] font-math italic text-[#112A20]">
          {course.featuredFormula || 'f(x)'}
        </span>
      </div>
    </div>
  );
}
