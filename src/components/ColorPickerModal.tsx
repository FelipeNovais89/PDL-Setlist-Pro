import React, { useState, useEffect } from 'react';
import { HexColorPicker } from 'react-colorful';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check } from 'lucide-react';

interface ColorPickerModalProps {
  initialColor: string;
  onConfirm: (color: string) => void;
  onCancel: () => void;
}

export function ColorPickerModal({ initialColor, onConfirm, onCancel }: ColorPickerModalProps) {
  const [color, setColor] = useState(initialColor);
  const [hexInput, setHexInput] = useState(initialColor);

  useEffect(() => {
    setHexInput(color);
  }, [color]);

  const handleHexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setHexInput(val);
    if (/^#[0-9A-F]{6}$/i.test(val)) {
      setColor(val);
    }
  };

  // Convert hex to rgb for sliders
  const hexToRgb = (hex: string) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : { r: 0, g: 0, b: 0 };
  };

  const rgbToHex = (r: number, g: number, b: number) => {
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  };

  const rgb = hexToRgb(color);

  const handleRgbChange = (channel: 'r' | 'g' | 'b', value: number) => {
    const newRgb = { ...rgb, [channel]: value };
    setColor(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
  };

  return (
    <div className="fixed inset-0 z-[800] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md" onClick={onCancel}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        onClick={e => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-xs rounded-[2rem] overflow-hidden flex flex-col shadow-2xl"
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Seletor de Cor</span>
          <button onClick={onCancel} className="p-1 hover:bg-slate-800 rounded-lg text-slate-500 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-6 flex flex-col items-center">
          <style>{`
            .react-colorful { width: 100% !important; height: 160px !important; border-radius: 1rem !important; }
            .react-colorful__saturation { border-bottom: none !important; border-radius: 1rem 1rem 0 0 !important; }
            .react-colorful__hue { height: 12px !important; border-radius: 0 0 1rem 1rem !important; }
            .react-colorful__pointer { width: 20px !important; height: 20px !important; }
          `}</style>
          
          <HexColorPicker color={color} onChange={setColor} />

          <div className="w-full space-y-4">
            {/* Hex Input */}
            <div className="space-y-1.5">
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-500">Código Hex</label>
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl shadow-inner border border-slate-700 shrink-0" style={{ backgroundColor: color }} />
                <input 
                  type="text" 
                  value={hexInput}
                  onChange={handleHexChange}
                  className="w-full bg-slate-800 border border-slate-700 h-10 px-3 rounded-xl focus:outline-none focus:border-yellow-500 text-sm font-mono uppercase"
                />
              </div>
            </div>

            {/* RGB Sliders */}
            <div className="space-y-2.5">
              {(['r', 'g', 'b'] as const).map(channel => (
                <div key={channel} className="space-y-0.5">
                  <div className="flex justify-between items-center text-[8px] font-black uppercase text-slate-500">
                    <span>{channel === 'r' ? 'Vermelho' : channel === 'g' ? 'Verde' : 'Azul'}</span>
                    <span className="font-mono">{rgb[channel]}</span>
                  </div>
                  <input 
                    type="range" 
                    min="0" 
                    max="255" 
                    value={rgb[channel]}
                    onChange={(e) => handleRgbChange(channel, parseInt(e.target.value))}
                    className="w-full accent-yellow-500 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 bg-slate-900 border-t border-slate-800 flex gap-3">
          <button 
            onClick={onCancel}
            className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold text-xs transition-all"
          >
            CANCELAR
          </button>
          <button 
            onClick={() => onConfirm(color)}
            className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-black text-xs transition-all"
          >
            CONFIRMAR
          </button>
        </div>
      </motion.div>
    </div>
  );
}
