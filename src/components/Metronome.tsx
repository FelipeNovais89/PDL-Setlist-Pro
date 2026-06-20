import React, { useState, useRef, useEffect } from 'react';
import { Play, Square, Plus, Minus, Settings, Pointer, Music, Volume2, Upload, Trash2, ChevronLeft, AlertCircle, Activity, Bell, BellOff } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useMetronome } from '../hooks/useMetronome';
import toast from 'react-hot-toast';

export function Metronome() {
  const {
    bpm, setBpm,
    isPlaying, togglePlay,
    beatsPerMeasure, setBeatsPerMeasure,
    currentBeat,
    subdivision, setSubdivision,
    beatStates, toggleBeatState,
    subdivisionStates, toggleSubdivisionState,
    volume, setVolume,
    soundType, setSoundType,
    customSounds, setCustomSounds,
    enablePerformanceAlerts, togglePerformanceAlerts
  } = useMetronome();

  useEffect(() => {
    const handleLag = (e: any) => {
      const { delay, analysis } = e.detail;
      toast((t) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-red-500 font-bold">
            <AlertCircle size={16} />
            <span>Travamento Detectado!</span>
          </div>
          <p className="text-xs text-slate-300">
            A linha principal atrasou <span className="font-mono font-bold text-white">{delay}ms</span>.
          </p>
          <p className="text-[10px] text-slate-400 italic">
            {analysis}
          </p>
          <button 
            onClick={() => toast.dismiss(t.id)}
            className="mt-2 text-[10px] uppercase font-bold text-slate-500 hover:text-white transition-colors"
          >
            Entendi
          </button>
        </div>
      ), {
        duration: 5000,
        position: 'top-center',
        style: {
          background: '#0f172a',
          color: '#fff',
          border: '1px solid #1e293b',
          borderRadius: '1rem',
          padding: '12px'
        }
      });
    };

    window.addEventListener('metronome-lag-detected', handleLag);
    return () => window.removeEventListener('metronome-lag-detected', handleLag);
  }, []);

  const [showTapArea, setShowTapArea] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showGearSettings, setShowGearSettings] = useState(false);
  const [editingCustomSound, setEditingCustomSound] = useState<string | null>(null);
  const [isEditingBpm, setIsEditingBpm] = useState(false);
  const [bpmInput, setBpmInput] = useState(bpm.toString());

  const setDefaultSound = () => {
    localStorage.setItem('metronome_default_sound', soundType);
  };

  const getTempoMarking = (bpm: number) => {
    if (bpm < 20) return "Larghissimo";
    if (bpm < 40) return "Grave";
    if (bpm < 60) return "Lento/Largo";
    if (bpm < 66) return "Larghetto";
    if (bpm < 76) return "Adagio";
    if (bpm < 108) return "Andante";
    if (bpm < 120) return "Moderato";
    if (bpm < 156) return "Allegro";
    if (bpm < 176) return "Vivace";
    if (bpm < 200) return "Presto";
    return "Prestissimo";
  };

  // Tap tempo
  const lastTapRef = useRef<number>(0);
  const tapTimesRef = useRef<number[]>([]);

  const handleTap = () => {
    const now = performance.now();
    if (lastTapRef.current) {
      const diff = now - lastTapRef.current;
      if (diff > 2000) {
        tapTimesRef.current = [];
      } else {
        tapTimesRef.current.push(diff);
        if (tapTimesRef.current.length > 4) {
          tapTimesRef.current.shift();
        }
        
        const avgDiff = tapTimesRef.current.reduce((a, b) => a + b, 0) / tapTimesRef.current.length;
        const newBpm = Math.round(60000 / avgDiff);
        if (newBpm >= 20 && newBpm <= 300) {
          setBpm(newBpm);
        }
      }
    }
    lastTapRef.current = now;
  };

  const timeSignatures = [
    "1/4", "2/4", "3/4", "4/4", 
    "5/4", "6/4", "3/8", "5/8", 
    "6/8", "7/8", "9/8", "12/8"
  ];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, id: string, type: 'high' | 'low') => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setCustomSounds(prev => prev.map(cs => {
        if (cs.id === id) {
          return { ...cs, [type === 'high' ? 'highDataUrl' : 'lowDataUrl']: dataUrl };
        }
        return cs;
      }));
    };
    reader.readAsDataURL(file);
  };

  const updateCustomSoundName = (id: string, name: string) => {
    setCustomSounds(prev => prev.map(cs => cs.id === id ? { ...cs, name } : cs));
  };

  const deleteCustomSound = (id: string) => {
    setCustomSounds(prev => prev.filter(cs => cs.id !== id));
    if (soundType === id) setSoundType('digital');
    setEditingCustomSound(null);
  };

  return (
    <div className="flex flex-col bg-slate-900 text-white p-6 max-w-sm mx-auto w-full rounded-3xl shadow-2xl overflow-hidden relative border border-slate-800 my-auto">
      {/* Visualizer */}
      <div className="h-32 flex items-center justify-center gap-2 mb-6">
        {Array.from({ length: beatsPerMeasure }).map((_, i) => (
          <div 
            key={i}
            onClick={() => toggleBeatState(i)}
            className={cn(
              "flex-1 h-full rounded-2xl transition-all duration-100 relative overflow-hidden cursor-pointer min-w-[12px]",
              "bg-slate-800/40",
              i === currentBeat && isPlaying ? "ring-2 ring-yellow-500/50" : ""
            )}
          >
            <div className={cn(
              "absolute bottom-0 left-0 right-0 rounded-2xl transition-all duration-150",
              beatStates[i] === 2 ? "h-full bg-yellow-500" : 
              beatStates[i] === 1 ? "h-1/2 bg-yellow-500/40" : "h-0 bg-transparent"
            )} />
            {i === currentBeat && isPlaying && (
              <motion.div 
                layoutId="active-beat"
                className="absolute inset-0 bg-white/10"
              />
            )}
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="space-y-8">
        {/* Beats */}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold text-slate-300 uppercase tracking-wider">Beats: {beatsPerMeasure}</span>
          <div className="flex items-center gap-4">
            <div className="w-4 h-6 bg-yellow-500 rounded-sm opacity-50" />
            <input 
              type="range" 
              min="1" 
              max="12" 
              step="1"
              value={beatsPerMeasure} 
              onChange={(e) => setBeatsPerMeasure(Number(e.target.value))}
              className="flex-1 accent-yellow-500 h-2 bg-slate-800 rounded-lg appearance-none"
            />
            <button 
              onClick={() => {
                setShowSettings(!showSettings);
                setShowGearSettings(false);
                setShowTapArea(false);
              }}
              className={cn(
                "w-12 h-10 rounded-xl flex items-center justify-center transition-colors",
                showSettings ? "bg-yellow-500 text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              )}
            >
              <Music size={18} />
            </button>
          </div>
        </div>

        {/* BPM Display & Controls */}
        <div className="flex flex-col items-center gap-6">
          <div className="flex items-center justify-center gap-6 w-full">
            <button 
              onClick={() => setBpm(Math.max(20, bpm - 1))}
              className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors active:scale-95 border border-slate-700 shadow-lg"
            >
              <Minus size={24} className="text-slate-200" />
            </button>
            
            <div className="text-center min-w-[100px] flex flex-col items-center">
              <p className="text-[10px] text-yellow-500 font-black tracking-[0.2em] uppercase mb-1">BPM</p>
              {isEditingBpm ? (
                <input
                  type="number"
                  autoFocus
                  value={bpmInput}
                  onChange={(e) => setBpmInput(e.target.value)}
                  onBlur={() => {
                    let newBpm = parseInt(bpmInput);
                    if (isNaN(newBpm)) newBpm = bpm;
                    newBpm = Math.max(20, Math.min(300, newBpm));
                    setBpm(newBpm);
                    setBpmInput(newBpm.toString());
                    setIsEditingBpm(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full text-6xl font-black tracking-tighter bg-transparent text-center outline-none border-b-2 border-yellow-500 text-white"
                />
              ) : (
                <p 
                  className="text-6xl font-black tracking-tighter cursor-pointer hover:text-yellow-400 transition-colors"
                  onClick={() => {
                    setBpmInput(bpm.toString());
                    setIsEditingBpm(true);
                  }}
                >
                  {bpm}
                </p>
              )}
            </div>

            <button 
              onClick={() => setBpm(Math.min(300, bpm + 1))}
              className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors active:scale-95 border border-slate-700 shadow-lg"
            >
              <Plus size={24} className="text-slate-200" />
            </button>
          </div>

          <input 
            type="range" 
            min="20" 
            max="300" 
            value={bpm} 
            onChange={(e) => setBpm(Number(e.target.value))}
            className="w-full accent-yellow-500 h-2 bg-slate-800 rounded-lg appearance-none"
          />
          
          <p className="text-yellow-500 font-bold uppercase tracking-widest text-sm">{getTempoMarking(bpm)}</p>
        </div>

        {/* Bottom Bar */}
        <div className="flex items-center justify-between pt-4 relative">
          <button 
            onClick={() => {
              setShowGearSettings(!showGearSettings);
              setShowSettings(false);
              setShowTapArea(false);
            }}
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center transition-colors z-10",
              showGearSettings ? "bg-yellow-500 text-slate-950" : "text-slate-300 hover:text-white hover:bg-slate-800"
            )}
          >
            <Settings size={24} />
          </button>

          <div className="relative flex items-center justify-center w-20 h-20">
            <AnimatePresence>
              {!showTapArea && (
                <motion.button 
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0, opacity: 0 }}
                  onClick={togglePlay}
                  className={cn(
                    "absolute inset-0 rounded-3xl flex items-center justify-center transition-all shadow-xl active:scale-95 z-10",
                    isPlaying ? "bg-yellow-500 text-slate-950" : "bg-slate-800 text-slate-400 border border-slate-700"
                  )}
                >
                  {isPlaying ? <Square size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" className="ml-2" />}
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <button 
            onClick={() => {
              setShowTapArea(!showTapArea);
              setShowSettings(false);
              setShowGearSettings(false);
            }}
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center transition-colors active:scale-95 z-10",
              showTapArea ? "bg-yellow-500 text-slate-950" : "text-slate-300 hover:text-white hover:bg-slate-800"
            )}
          >
            <Pointer size={24} />
          </button>
        </div>
      </div>

      {/* Tap Area Overlay */}
      <AnimatePresence>
        {showTapArea && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTapArea(false)}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] z-20"
            />
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="absolute inset-x-0 bottom-0 h-64 bg-slate-800 rounded-t-3xl flex flex-col items-center justify-start pt-6 cursor-pointer active:bg-slate-700 transition-colors z-30 border-t border-slate-700"
              onClick={handleTap}
            >
            <div className="absolute -top-10 left-0 right-0 text-center">
              <p className="text-yellow-500 font-bold bg-slate-900/80 inline-block px-4 py-1 rounded-full backdrop-blur-sm border border-slate-800">
                Toque repetidamente para ajustar o BPM: {bpm}
              </p>
            </div>
            <Pointer size={64} className="text-slate-400 opacity-50 mt-10" />
            
            <button 
              onClick={(e) => { e.stopPropagation(); setShowTapArea(false); }}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-200"
            >
              <Minus size={16} />
            </button>
          </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Gear Settings Bottom Sheet */}
      <AnimatePresence>
        {showGearSettings && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowGearSettings(false)}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] z-30"
            />
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="absolute inset-x-0 bottom-0 bg-slate-800 rounded-t-3xl p-6 z-40 shadow-[0_-10px_40px_rgba(0,0,0,0.5)] max-h-[80vh] overflow-y-auto border-t border-slate-700"
            >
            {editingCustomSound ? (
              <div>
                <div className="flex justify-between items-center mb-6">
                  <button 
                    onClick={() => setEditingCustomSound(null)}
                    className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-slate-200"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <h3 className="text-lg font-bold">Editar Som</h3>
                  <div className="w-8" />
                </div>

                <div className="space-y-6">
                  <div>
                    <label className="text-sm font-bold text-slate-200 mb-2 block">Nome do Som</label>
                    <input 
                      type="text"
                      value={customSounds.find(c => c.id === editingCustomSound)?.name || ''}
                      onChange={e => updateCustomSoundName(editingCustomSound, e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white focus:outline-none focus:border-yellow-500"
                      placeholder="Ex: Bateria, Palmas..."
                    />
                  </div>

                  <div>
                    <label className="text-sm font-bold text-slate-200 mb-2 block">Som Agudo (Acento)</label>
                    <div className="relative">
                      <input 
                        type="file" 
                        accept="audio/*" 
                        onChange={e => handleFileUpload(e, editingCustomSound, 'high')}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className={cn(
                        "w-full rounded-xl p-4 flex items-center justify-center gap-2 transition-colors",
                        customSounds.find(c => c.id === editingCustomSound)?.highDataUrl 
                          ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/50" 
                          : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                      )}>
                        <Upload size={18} />
                        <span>{customSounds.find(c => c.id === editingCustomSound)?.highDataUrl ? 'Substituir arquivo...' : 'Fazer upload de áudio...'}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-sm font-bold text-slate-200 mb-2 block">Som Grave (Normal)</label>
                    <div className="relative">
                      <input 
                        type="file" 
                        accept="audio/*" 
                        onChange={e => handleFileUpload(e, editingCustomSound, 'low')}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className={cn(
                        "w-full rounded-xl p-4 flex items-center justify-center gap-2 transition-colors",
                        customSounds.find(c => c.id === editingCustomSound)?.lowDataUrl 
                          ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/50" 
                          : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                      )}>
                        <Upload size={18} />
                        <span>{customSounds.find(c => c.id === editingCustomSound)?.lowDataUrl ? 'Substituir arquivo...' : 'Fazer upload de áudio...'}</span>
                      </div>
                    </div>
                  </div>

                  {!['digital', 'woodblock', 'classic'].includes(editingCustomSound || '') && (
                    <button 
                      onClick={() => deleteCustomSound(editingCustomSound!)}
                      className="w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 text-red-400 bg-red-400/10 hover:bg-red-400/20 transition-colors mt-8"
                    >
                      <Trash2 size={18} />
                      Excluir Som Personalizado
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-lg font-bold">Configurações de Som</h3>
                  <button 
                    onClick={() => setShowGearSettings(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-200"
                  >
                    <Minus size={16} />
                  </button>
                </div>

                <h3 className="text-sm font-bold mb-4 text-slate-200">Volume do Bip</h3>
                <div className="flex items-center gap-4 mb-8">
                  <Volume2 size={20} className="text-slate-300" />
                  <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.01"
                    value={volume} 
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="flex-1 accent-yellow-500 h-2 bg-slate-900 rounded-lg appearance-none"
                  />
                </div>

                <h3 className="text-sm font-bold mb-4 text-slate-200">Tipo de Som</h3>
                <div className="flex flex-col gap-2 mb-8">
                  {customSounds.map(cs => (
                    <div key={cs.id} className="flex gap-2">
                      <button
                        onClick={() => setSoundType(cs.id)}
                        className={cn(
                          "flex-1 py-3 rounded-xl font-bold transition-colors text-sm text-left px-4",
                          soundType === cs.id ? "bg-yellow-500 text-slate-950" : "bg-slate-700 text-slate-200 hover:bg-slate-600"
                        )}
                      >
                        {cs.name}
                      </button>
                      <button 
                        onClick={() => setEditingCustomSound(cs.id)}
                        className="w-12 rounded-xl bg-slate-700 flex items-center justify-center text-slate-200 hover:bg-slate-600 transition-colors"
                      >
                        <Settings size={16} />
                      </button>
                    </div>
                  ))}

                  <button
                    onClick={() => {
                      const newId = 'custom_' + Date.now();
                      setCustomSounds([...customSounds, { id: newId, name: 'Novo Som', highDataUrl: null, lowDataUrl: null }]);
                      setEditingCustomSound(newId);
                    }}
                    className="w-full py-3 rounded-xl font-bold transition-colors text-sm bg-slate-800/30 text-slate-300 border border-slate-800 border-dashed hover:bg-slate-800/50 flex items-center justify-center gap-2"
                  >
                    <Plus size={16} />
                    Criar Novo Som
                  </button>
                </div>

                <h3 className="text-sm font-bold mb-4 text-slate-200">Diagnóstico de Performance</h3>
                <button
                  onClick={togglePerformanceAlerts}
                  className={cn(
                    "w-full py-3 rounded-xl font-bold transition-all text-sm flex items-center justify-between px-4 mb-4",
                    enablePerformanceAlerts ? "bg-yellow-500/10 text-yellow-500 border border-yellow-500/30" : "bg-slate-800 text-slate-400"
                  )}
                >
                  <div className="flex items-center gap-2">
                    {enablePerformanceAlerts ? <Bell size={18} /> : <BellOff size={18} />}
                    <span>Alertas de Travamento</span>
                  </div>
                  <div className={cn(
                    "w-10 h-5 rounded-full relative transition-colors",
                    enablePerformanceAlerts ? "bg-yellow-500" : "bg-slate-600"
                  )}>
                    <div className={cn(
                      "absolute top-1 w-3 h-3 bg-white rounded-full transition-all",
                      enablePerformanceAlerts ? "left-6" : "left-1"
                    )} />
                  </div>
                </button>

                <button
                  onClick={() => {
                    setDefaultSound();
                    const btn = document.getElementById('btn-default-sound');
                    if (btn) {
                      const originalText = btn.innerText;
                      btn.innerText = 'Definido como Padrão!';
                      btn.classList.add('bg-emerald-500', 'text-white');
                      btn.classList.remove('bg-slate-800', 'text-slate-200');
                      setTimeout(() => {
                        btn.innerText = originalText;
                        btn.classList.remove('bg-emerald-500', 'text-white');
                        btn.classList.add('bg-slate-800', 'text-slate-200');
                      }, 2000);
                    }
                  }}
                  id="btn-default-sound"
                  className="w-full py-3 rounded-xl font-bold transition-all text-sm bg-slate-800 text-slate-200 hover:bg-slate-700 flex items-center justify-center gap-2 mt-4"
                >
                  Definir Selecionado como Padrão
                </button>
              </div>
            )}
          </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Settings Bottom Sheet */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] z-30"
            />
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="absolute inset-x-0 bottom-0 bg-slate-800 rounded-t-3xl p-6 z-40 shadow-[0_-10px_40px_rgba(0,0,0,0.5)] border-t border-slate-700"
            >
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold">Subdivisions: {subdivision}</h3>
              <button 
                onClick={() => setShowSettings(false)}
                className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-slate-200"
              >
                <Minus size={16} />
              </button>
            </div>
            
            <div className="flex justify-between gap-2 mb-8">
              {[1, 2, 3, 4, 5].map(sub => (
                <button
                  key={sub}
                  onClick={() => setSubdivision(sub)}
                  className={cn(
                    "flex-1 py-3 rounded-xl font-bold transition-colors",
                    subdivision === sub ? "bg-yellow-500 text-slate-950" : "bg-slate-700 text-slate-200 hover:bg-slate-600"
                  )}
                >
                  {sub}
                </button>
              ))}
            </div>

            <h3 className="text-lg font-bold mb-4">Sons das Subdivisões</h3>
            <div className="flex gap-2 mb-8">
              {Array.from({ length: beatsPerMeasure }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => toggleSubdivisionState(i)}
                  className={cn(
                    "flex-1 py-3 rounded-xl font-bold transition-colors",
                    subdivisionStates[i] === 2 ? "bg-yellow-500 text-slate-950" : 
                    subdivisionStates[i] === 1 ? "bg-yellow-500/30 text-yellow-500 border border-yellow-500/30" : 
                    "bg-slate-700 text-slate-400"
                  )}
                >
                  {i + 1}
                </button>
              ))}
            </div>

            <h3 className="text-lg font-bold mb-4">Time signature</h3>
            <div className="grid grid-cols-4 gap-3">
              {timeSignatures.map(ts => {
                const num = parseInt(ts.split('/')[0]);
                return (
                  <button
                    key={ts}
                    onClick={() => setBeatsPerMeasure(num)}
                    className={cn(
                      "py-3 rounded-xl font-bold transition-colors",
                      beatsPerMeasure === num ? "bg-yellow-500 text-slate-950" : "bg-slate-700 text-slate-200 hover:bg-slate-600"
                    )}
                  >
                    {ts}
                  </button>
                );
              })}
            </div>
          </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
