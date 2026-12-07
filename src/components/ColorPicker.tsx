import React, { useState, useEffect, useRef } from 'react';
import { cx } from './ui';

interface ColorPickerProps {
  color: string;
  onChange: (color: string) => void;
}

export const ColorPicker: React.FC<ColorPickerProps> = ({ color, onChange }) => {
  const [open, setOpen] = useState(false);
  const [hue, setHue] = useState(0);
  const [sv, setSv] = useState({ s: 1, v: 1 });
  const pickerRef = useRef<HTMLDivElement>(null);

  // Parse current color to HSV
  useEffect(() => {
    const hex = color.replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;
    
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, v = max;
    const d = max - min;
    s = max === 0 ? 0 : d / max;
    if (max !== min) {
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    setHue(h * 360);
    setSv({ s, v });
  }, [color]);

  const hsvToHex = (h: number, s: number, v: number): string => {
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  };

  const handleSatVal = (e: React.MouseEvent) => {
    const rect = (e.target as HTMLDivElement).getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    setSv({ s, v });
    onChange(hsvToHex(hue, s, v));
  };

  const handleHue = (e: React.MouseEvent) => {
    const rect = (e.target as HTMLDivElement).getBoundingClientRect();
    const h = Math.max(0, Math.min(360, (e.clientX - rect.left) / rect.width * 360));
    setHue(h);
    onChange(hsvToHex(h, sv.s, sv.v));
  };

  const handleClickOutside = (e: MouseEvent) => {
    if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div className="relative" ref={pickerRef}>
      <button
        onClick={() => setOpen(!open)}
        style={{ background: color, width: 28, height: 20, border: '1px solid #333', borderRadius: 4 }}
        className="flex-shrink-0"
        aria-label="Pick color"
      />
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-panel border border-line rounded-[8px] p-2 shadow-[0_8px_32px_rgba(0,0,0,0.4)] z-50 w-48">
          {/* Saturation/Value picker */}
          <div
            className="relative h-32 rounded-[4px] overflow-hidden cursor-crosshair"
            style={{ background: `hsl(${hue}, 100%, 50%)` }}
            onMouseDown={handleSatVal}
            onMouseMove={e => e.buttons === 1 && handleSatVal(e)}
          >
            <div className="absolute inset-0 bg-gradient-to-r from-transparent to-black" />
            <div className="absolute inset-0 bg-gradient-to-t from-black to-transparent" />
            <div
              className="absolute w-3 h-3 rounded-full border-2 border-white transform -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{ left: `${sv.s * 100}%`, top: `${(1 - sv.v) * 100}%` }}
            />
          </div>
          {/* Hue slider */}
          <div
            className="relative h-4 mt-2 rounded-[4px] overflow-hidden cursor-pointer bg-gradient-to-r from-red via-yellow from-lime via-cyan from-blue via-magenta to-red"
            onMouseDown={handleHue}
            onMouseMove={e => e.buttons === 1 && handleHue(e)}
          >
            <div
              className="absolute w-1 h-full bg-white/50 pointer-events-none"
              style={{ left: `${(hue / 360) * 100}%` }}
            />
          </div>
          {/* Hex input */}
          <input
            type="text"
            value={hsvToHex(hue, sv.s, sv.v).toUpperCase()}
            onChange={e => {
              const hex = e.target.value;
              if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
                onChange(hex);
              }
            }}
            className="w-full mt-2 px-2 py-1 text-[11px] bg-raised border border-line rounded-[4px] font-mono text-center"
            placeholder="#RRGGBB"
          />
        </div>
      )}
    </div>
  );
};