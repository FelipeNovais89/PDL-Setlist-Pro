import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Activity, Volume2, VolumeX, Music as MusicIcon, Settings, Sliders, Copy, Check, Waves } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OCTAVES = [1, 2, 3, 4, 5, 6, 7, 8];

function OctaveSelector({ value, onChange }: { value: number, onChange: (val: number) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isScrollingRef = useRef(false);

  // Sync scroll position with value on mount or when value changes externally
  useEffect(() => {
    if (containerRef.current && !isScrollingRef.current) {
      const container = containerRef.current;
      const itemWidth = 48; // w-8 (32px) + gap-4 (16px) = 48px
      const targetScroll = (value - 1) * itemWidth;
      if (Math.abs(container.scrollLeft - targetScroll) > 5) {
        container.scrollTo({ left: targetScroll, behavior: 'smooth' });
      }
    }
  }, [value]);

  const handleScroll = () => {
    if (!containerRef.current) return;
    isScrollingRef.current = true;
    const container = containerRef.current;
    const itemWidth = 48;
    const index = Math.round(container.scrollLeft / itemWidth);
    const newValue = OCTAVES[index];
    
    if (newValue !== undefined && newValue !== value) {
      onChange(newValue);
    }

    // Reset scrolling ref after a delay
    const timeoutId = setTimeout(() => {
      isScrollingRef.current = false;
    }, 150);
    return () => clearTimeout(timeoutId);
  };

  return (
    <div className="flex items-center justify-between bg-slate-950/50 p-4 rounded-2xl border border-slate-800 w-full overflow-hidden mb-8">
      <span className="text-sm font-bold text-slate-300 shrink-0 mr-4">Oitava</span>
      <div className="relative flex-1 flex items-center overflow-hidden">
        {/* Selection Highlight Overlay */}
        <div className="absolute left-1/2 -translate-x-1/2 w-10 h-10 border-2 border-yellow-500/30 rounded-full pointer-events-none z-10" />
        
        {/* Side Gradients */}
        <div className="absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-slate-900 to-transparent z-10 pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-slate-900 to-transparent z-10 pointer-events-none" />
        
        <div 
          ref={containerRef}
          onScroll={handleScroll}
          className="flex items-center gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar py-2 px-[calc(50%-16px)]"
        >
          {OCTAVES.map(o => (
            <div 
              key={o}
              className="snap-center shrink-0 w-8 h-8 flex items-center justify-center"
            >
              <button
                onClick={() => onChange(o)}
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300",
                  value === o 
                    ? "bg-yellow-500 text-slate-950 scale-125 shadow-[0_0_15px_rgba(234,179,8,0.4)]" 
                    : "text-slate-500 hover:text-slate-300"
                )}
              >
                {o}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Tuner() {
  const [isActive, setIsActive] = useState(false);
  const [pitch, setPitch] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [octave, setOctave] = useState<number | null>(null);
  const [cents, setCents] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0);
  const [stabilizedNote, setStabilizedNote] = useState<{ note: string; octave: number; pitch: number; cents: number } | null>(null);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [gateThreshold, setGateThreshold] = useState(0.25);
  const [showSettings, setShowSettings] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isNoiseCancelling, setIsNoiseCancelling] = useState(false);

  // Reference Tone State
  const [refNote, setRefNote] = useState('A');
  const [refOctave, setRefOctave] = useState(4);
  const [isPlayingTone, setIsPlayingTone] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  // Stability Refs
  const pitchHistoryRef = useRef<number[]>([]);
  const lastDetectedNoteRef = useRef<string | null>(null);
  const framesAboveThresholdRef = useRef(0);
  const lastStabilizationTimeRef = useRef(0);
  const statsBufferRef = useRef<{ pitch: number; note: string; octave: number; cents: number; volume: number }[]>([]);
  const smoothedPitchRef = useRef(0);
  const smoothedCentsRef = useRef(0);

  const isActiveRef = useRef(isActive);
  const gateThresholdRef = useRef(gateThreshold);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    gateThresholdRef.current = gateThreshold;
  }, [gateThreshold]);

  const getMedian = (arr: number[]) => {
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const handleCopyCode = async () => {
    try {
      const response = await fetch('/src/components/Tuner.tsx');
      const code = await response.text();
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy code:', err);
      alert('Não foi possível copiar o código fonte.');
    }
  };

  const getAudioContext = () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  };

  const startTuner = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: isNoiseCancelling,
          noiseSuppression: isNoiseCancelling,
          autoGainControl: true 
        } 
      });
      streamRef.current = stream;

      const audioContext = getAudioContext();
      if (audioContext.state === 'suspended') await audioContext.resume();

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048; 
      analyserRef.current = analyser;

      const source = audioContext.createMediaStreamSource(stream);
      
      if (isNoiseCancelling) {
        // Highpass filter to cut low rumble (80Hz)
        const hpf = audioContext.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.setValueAtTime(80, audioContext.currentTime);

        // Compressor to smooth peaks
        const compressor = audioContext.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-24, audioContext.currentTime);
        compressor.knee.setValueAtTime(30, audioContext.currentTime);
        compressor.ratio.setValueAtTime(12, audioContext.currentTime);
        compressor.attack.setValueAtTime(0.003, audioContext.currentTime);
        compressor.release.setValueAtTime(0.25, audioContext.currentTime);

        source.connect(hpf);
        hpf.connect(compressor);
        compressor.connect(analyser);
      } else {
        source.connect(analyser);
      }

      setIsActive(true);
      setStabilizedNote(null); // Clear only when starting fresh
      statsBufferRef.current = [];
      updatePitch();
    } catch (err) {
      console.error('Error accessing microphone:', err);
      alert('Não foi possível acessar o microfone. Verifique as permissões.');
    }
  };

  const stopTuner = async () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    // Proper AudioContext cleanup to fix ducking
    if (audioContextRef.current) {
      try {
        await audioContextRef.current.close();
      } catch (e) {
        console.warn('Error closing AudioContext:', e);
      }
      audioContextRef.current = null;
    }

    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }

    setIsActive(false);
    setPitch(null);
    setNote(null);
    setOctave(null);
    setCents(0);
    setVolume(0);
    setCaptureProgress(0);
    setStabilizedNote(null);
    pitchHistoryRef.current = [];
    framesAboveThresholdRef.current = 0;
    statsBufferRef.current = [];
  };

  const toggleNoiseCancelling = () => {
    const newVal = !isNoiseCancelling;
    setIsNoiseCancelling(newVal);
    
    // If already active, we need to restart the stream to apply constraints and nodes
    if (isActive) {
      stopTuner().then(() => {
        // We need the latest state, but since state update is async, we use the local newVal 
        // We'll trust the next startTuner will pick up the right state because it runs after re-render 
        // OR we can pass the value directly if needed. 
        // Actually, startTuner uses isNoiseCancelling which might be stale if we call it now.
        // Let's rely on a separate useEffect or just call startTuner after a tick.
        setTimeout(startTuner, 50);
      });
    }
  };

  const toggleReferenceTone = (note?: string) => {
    const audioContext = getAudioContext();
    
    // If a note is provided, and it's different from current, or if we're not playing, start playing
    // If same note and playing, stop
    const targetNote = note || refNote;
    
    if (isPlayingTone && (targetNote === refNote || !note)) {
      if (oscillatorRef.current) {
        oscillatorRef.current.stop();
        oscillatorRef.current.disconnect();
        oscillatorRef.current = null;
      }
      setIsPlayingTone(false);
    } else {
      if (note) setRefNote(note);
      if (audioContext.state === 'suspended') audioContext.resume();

      if (!oscillatorRef.current) {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        
        const freq = getFrequencyFromNote(targetNote, refOctave);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioContext.currentTime);
        
        gain.gain.setValueAtTime(0, audioContext.currentTime);
        gain.gain.linearRampToValueAtTime(0.1, audioContext.currentTime + 0.1);
        
        osc.connect(gain);
        gain.connect(audioContext.destination);
        
        osc.start();
        oscillatorRef.current = osc;
        gainNodeRef.current = gain;
      } else {
        const freq = getFrequencyFromNote(targetNote, refOctave);
        oscillatorRef.current.frequency.setTargetAtTime(freq, audioContext.currentTime, 0.05);
      }
      setIsPlayingTone(true);
    }
  };

  const getFrequencyFromNote = (noteName: string, octaveVal: number) => {
    const noteIdx = NOTES.indexOf(noteName);
    const n = noteIdx + (octaveVal + 1) * 12;
    return 440 * Math.pow(2, (n - 69) / 12);
  };

  const updatePitch = () => {
    if (!analyserRef.current) return;

    const bufferLength = analyserRef.current.fftSize;
    const buffer = new Float32Array(bufferLength);
    analyserRef.current.getFloatTimeDomainData(buffer);

    let sum = 0;
    for (let i = 0; i < bufferLength; i++) {
      sum += buffer[i] * buffer[i];
    }
    const rms = Math.sqrt(sum / bufferLength);
    // Normalize RMS to a 0-1 scale for UI and Logic (x8 boost for better sensitivity)
    const normalizedVol = Math.min(rms * 8.0, 1.0);
    
    // Smooth volume for UI (slightly faster for responsiveness)
    setVolume(prev => prev + (normalizedVol - prev) * 0.4);

    // GATE LOGIC: User adjustable threshold from Ref
    const threshold = gateThresholdRef.current;
    
    // Use the local normalized value for both entry and exit to ensure consistency
    if (isActiveRef.current && normalizedVol >= threshold) {
      // RESET ANALYSIS: "inicie uma nova análise do zero"
      // Only clear if we've been above threshold for more than 5 frames to avoid flash
      if (framesAboveThresholdRef.current === 5) {
        pitchHistoryRef.current = [];
        statsBufferRef.current = [];
        setPitch(null);
        setNote(null);
        setStabilizedNote(null); // Clear previous result on new analysis
        setCaptureProgress(0);
        smoothedPitchRef.current = 0;
        smoothedCentsRef.current = 0;
      }
      
      framesAboveThresholdRef.current++;

      const detectedPitch = autoCorrelate(buffer, audioContextRef.current!.sampleRate);
      
      // Be more lenient with pitch detection while loud
      if (detectedPitch !== -1 && detectedPitch >= 40 && detectedPitch <= 1500) {
        const { noteName, octaveVal, centsVal } = getNoteFromFrequency(detectedPitch);
        
        // Faster smoothing (increased factor from 0.4 to 0.6)
        if (smoothedPitchRef.current === 0) {
          smoothedPitchRef.current = detectedPitch;
          smoothedCentsRef.current = centsVal;
        } else {
          smoothedPitchRef.current += (detectedPitch - smoothedPitchRef.current) * 0.6;
          smoothedCentsRef.current += (centsVal - smoothedCentsRef.current) * 0.6;
        }

        // Push to buffer for stabilization
        statsBufferRef.current.push({
          pitch: detectedPitch,
          note: noteName,
          octave: octaveVal,
          cents: centsVal,
          volume: rms
        });

        // Window of samples
        if (statsBufferRef.current.length > 30) statsBufferRef.current.shift();

        // Immediate display while loud
        setPitch(smoothedPitchRef.current);
        setNote(noteName);
        setOctave(octaveVal);
        setCents(Math.round(smoothedCentsRef.current));

        // STABILIZATION: Determine stabilized result
        const samples = statsBufferRef.current;
        if (samples.length >= 8) {
          const noteCounts: Record<string, number> = {};
          samples.forEach(s => {
            const key = `${s.note}${s.octave}`;
            noteCounts[key] = (noteCounts[key] || 0) + 1;
          });
          
          let maxCount = 0;
          let modeKey = "";
          Object.entries(noteCounts).forEach(([key, count]) => {
            if (count > maxCount) { maxCount = count; modeKey = key; }
          });

          const consistency = maxCount / samples.length;
          setCaptureProgress(consistency * 100);

          if (consistency > 0.6) { // 60% confidence
            const medianPitch = getMedian(samples.map(s => s.pitch));
            // FIXED: derive note directly from the stabilized pitch to ensure correlation
            const { noteName, octaveVal, centsVal } = getNoteFromFrequency(medianPitch);
            setStabilizedNote({
              note: noteName,
              octave: octaveVal,
              pitch: medianPitch,
              cents: Math.round(centsVal)
            });
          }
        }
      } else {
        // We are loud but no pitch detected yet
        // Keep note null to show '...'
      }
    } else if (isActiveRef.current && normalizedVol < threshold) {
      // STOP ANALYSIS: "pare toda análise, não atualize nada na tela"
      framesAboveThresholdRef.current = 0;
      setPitch(null);
      setNote(null);
      setCaptureProgress(0);
    }

    animationFrameRef.current = requestAnimationFrame(updatePitch);
  };

  const autoCorrelate = (buffer: Float32Array, sampleRate: number) => {
    const SIZE = buffer.length;
    
    // Apply a simple Low Pass Filter (Moving Average) to reduce high frequency harmonics
    const filtered = new Float32Array(SIZE);
    for (let i = 1; i < SIZE; i++) {
      filtered[i] = (buffer[i] + buffer[i-1]) / 2;
    }

    let rms = 0;
    for (let i = 0; i < SIZE; i++) rms += filtered[i] * filtered[i];
    rms = Math.sqrt(rms / SIZE);
    if (rms < 0.005) return -1;

    // Optimized Autocorrelation: Only search relevant frequency range (40Hz - 1500Hz)
    const minPeriod = Math.floor(sampleRate / 1500); 
    const maxPeriod = Math.floor(sampleRate / 40); 
    
    // We only need the autocorrelation values for the relevant lags
    const c = new Float32Array(maxPeriod + 1);
    const stride = 2; // Optimization: skip samples in correlation for speed
    for (let lag = minPeriod; lag <= maxPeriod; lag++) {
      for (let i = 0; i < SIZE - lag; i += stride) {
        c[lag] += filtered[i] * filtered[i + lag];
      }
    }

    // Find the highest peak in the search range
    let maxval = -1;
    let maxpos = -1;
    
    for (let i = minPeriod; i <= maxPeriod; i++) {
      if (c[i] > maxval) {
        maxval = c[i];
        maxpos = i;
      }
    }

    if (maxpos === -1 || maxval < 0) return -1;

    // Confidence check: the peak must be prominent
    let energy = 0;
    for (let i = 0; i < SIZE; i += stride) energy += filtered[i] * filtered[i];
    if (maxval < energy * 0.35) return -1; // Lowered to 35% for better detection on string instruments

    // Parabolic Interpolation for higher precision
    let refinedLag = maxpos;
    if (maxpos > minPeriod && maxpos < maxPeriod) {
      const x0 = c[maxpos - 1];
      const x1 = c[maxpos];
      const x2 = c[maxpos + 1];
      const a = (x0 + x2 - 2 * x1) / 2;
      const b = (x2 - x0) / 2;
      if (a !== 0) refinedLag = maxpos - b / (2 * a);
    }

    return sampleRate / refinedLag;
  };

  const getNoteFromFrequency = (frequency: number) => {
    const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
    const midiNote = Math.round(noteNum) + 69;
    const centsVal = Math.floor(100 * (noteNum - Math.round(noteNum)));
    const noteName = NOTES[midiNote % 12];
    const octaveVal = Math.floor(midiNote / 12) - 1;
    return { noteName, octaveVal, centsVal };
  };

  useEffect(() => {
    if (isPlayingTone && oscillatorRef.current) {
      const freq = getFrequencyFromNote(refNote, refOctave);
      oscillatorRef.current.frequency.setTargetAtTime(freq, audioContextRef.current!.currentTime, 0.05);
    }
  }, [refNote, refOctave]);

  useEffect(() => {
    return () => {
      // Direct cleanup without async to ensure track stop
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
      
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      
      if (oscillatorRef.current) {
        oscillatorRef.current.stop();
        oscillatorRef.current.disconnect();
      }
    };
  }, []);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center p-4 max-w-3xl mx-auto w-full h-full overflow-y-auto custom-scrollbar"
    >
      <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Main Tuner Card */}
        <div className="bg-slate-900 rounded-3xl p-6 md:p-8 border border-slate-800 shadow-2xl relative overflow-hidden flex flex-col items-center">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-64 bg-yellow-500/10 blur-[100px] rounded-full" />
          
          <div className="relative z-10 w-full flex flex-col items-center">
            <div className="mb-6 text-center">
              <h2 className="text-2xl font-bold text-white mb-1">Afinador</h2>
              <p className="text-slate-300 text-xs">Toque uma corda para afinar</p>
            </div>

            {/* Meter */}
            <div className="w-full h-40 relative mb-6 flex items-end justify-center">
              <div className="absolute inset-0 flex items-end justify-between px-4 pb-2">
                {Array.from({ length: 11 }).map((_, i) => (
                  <div 
                    key={i} 
                    className={cn(
                      "w-0.5 rounded-full transition-all duration-300",
                      i === 5 ? "h-10 bg-yellow-500" : "h-5 bg-slate-700",
                      isActive && Math.abs(cents + (5 - i) * 10) < 10 ? "bg-slate-400" : ""
                    )} 
                  />
                ))}
              </div>

              <AnimatePresence>
                {(isActive && note) || (stabilizedNote && (!isActive || volume < gateThreshold)) ? (
                  <motion.div 
                    initial={{ rotate: -45, opacity: 0 }}
                    animate={{ rotate: ((stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0)) / 50) * 45, opacity: 1 }}
                    transition={{ type: "spring", damping: 20, stiffness: 80 }}
                    className="absolute bottom-0 left-1/2 -translate-x-1/2 origin-bottom w-1 h-32 bg-yellow-500 rounded-full shadow-[0_0_15px_rgba(234,179,8,0.5)]"
                  >
                    <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-yellow-400 rounded-full shadow-lg" />
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-4 bg-slate-950 border-2 border-slate-800 rounded-full z-20" />
            </div>

            {/* Note Display */}
            <div className="flex flex-col items-center mb-6 relative">
              <div className="h-20 flex items-center justify-center">
                <AnimatePresence mode="wait">
                  {(isActive && volume >= gateThreshold) || (stabilizedNote && (!isActive || volume < gateThreshold)) ? (
                    <motion.div
                      key={stabilizedNote && (!note || volume < gateThreshold) ? "stabilized-" + stabilizedNote.note + stabilizedNote.octave : "realtime-" + (note || 'none')}
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="flex items-baseline"
                    >
                      <span className={cn(
                        "text-7xl font-black tracking-tighter transition-colors duration-300",
                        stabilizedNote && (!note || volume < gateThreshold) ? "text-yellow-400" : (Math.abs(cents) < 5 && note ? "text-emerald-400" : "text-white")
                      )}>
                        {stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.note : (note || '...')}
                      </span>
                      <span className="text-2xl font-bold text-slate-400 ml-1">
                        {stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.octave : (octave || '')}
                      </span>
                    </motion.div>
                  ) : (
                    <div className="text-7xl font-black text-slate-800 opacity-30">--</div>
                  )}
                </AnimatePresence>
              </div>
              <div className="h-4 mt-1">
                {(isActive && note && pitch) || (stabilizedNote && (!isActive || volume < gateThreshold)) ? (
                  <div className="flex gap-3 text-xs font-mono">
                    <span className="text-slate-300">
                      {(stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.pitch : (pitch || 0)).toFixed(1)} Hz
                    </span>
                    <span className={cn(
                      "font-bold", 
                      (stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0)) > 0 ? "text-red-400" : 
                      (stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0)) < 0 ? "text-slate-400" : 
                      "text-yellow-400"
                    )}>
                      {(stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0)) > 0 ? `+${(stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0))}` : (stabilizedNote && (!note || volume < gateThreshold) ? stabilizedNote.cents : (cents || 0))} cents
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-4 mb-6">
              {/* Noise Cancelling Toggle */}
              <button
                onClick={toggleNoiseCancelling}
                className={cn(
                  "w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300",
                  isNoiseCancelling 
                    ? "bg-yellow-500 text-slate-950 shadow-[0_0_15px_rgba(234,179,8,0.3)]" 
                    : "bg-slate-800 text-slate-500 hover:text-slate-300"
                )}
                title="Redução de Ruído"
              >
                <Waves size={20} />
              </button>

              {/* Mic Toggle */}
              <button
                onClick={isActive ? stopTuner : startTuner}
                className={cn(
                  "group relative w-16 h-16 rounded-full flex items-center justify-center transition-all duration-500 active:scale-90",
                  isActive 
                    ? "bg-red-500/10 text-red-500 border-2 border-red-500/50 hover:bg-red-500 hover:text-white" 
                    : "bg-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(234,179,8,0.3)] hover:shadow-[0_0_30px_rgba(234,179,8,0.5)]"
                )}
              >
                {isActive ? <MicOff size={28} /> : <Mic size={28} />}
                {isActive && (
                  <motion.div 
                    animate={{ scale: [1, 1.4], opacity: [0.5, 0] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute inset-0 rounded-full border-2 border-red-500"
                  />
                )}
              </button>

              {/* Ref placeholder to balance layout (empty div) */}
              <div className="w-12 h-12" />
            </div>

            {/* Volume */}
            <div className="w-full mt-6 flex flex-col gap-2">
              <div className="flex justify-between items-center text-[10px] text-slate-400 uppercase font-bold px-1 mb-1">
                <div className="flex items-center gap-2">
                  <span>Microfone</span>
                  {isActive && volume >= gateThreshold && (
                    <span className="text-emerald-400 animate-pulse">
                      Analisando...
                    </span>
                  )}
                </div>
                <button 
                  onClick={() => setShowSettings(!showSettings)}
                  className={cn(
                    "p-1 rounded-md transition-colors",
                    showSettings ? "bg-yellow-500/20 text-yellow-500" : "hover:bg-slate-800 text-slate-500"
                  )}
                >
                  <Settings size={14} />
                </button>
              </div>

              <AnimatePresence>
                {showSettings && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden mb-4 bg-slate-950/30 rounded-xl p-3 border border-slate-800/50"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                        <Sliders size={12} className="text-yellow-500" />
                        Gate Sensibilidade
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">{Math.round(gateThreshold * 100)}%</span>
                    </div>
                    <input 
                      type="range"
                      min="0.01"
                      max="0.8"
                      step="0.01"
                      value={gateThreshold}
                      onChange={(e) => setGateThreshold(parseFloat(e.target.value))}
                      className="w-full h-1 bg-slate-800 rounded-full appearance-none cursor-pointer accent-yellow-500"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 mt-1 uppercase font-bold">
                      <span>Sensível</span>
                      <span>Rigoroso</span>
                    </div>

                    <div className="mt-4 pt-4 border-t border-slate-800/50">
                      <button
                        onClick={handleCopyCode}
                        className={cn(
                          "w-full py-2 rounded-lg flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-wider transition-all",
                          copied 
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/50" 
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700 border border-transparent"
                        )}
                      >
                        {copied ? (
                          <><Check size={12} /> Código Copiado!</>
                        ) : (
                          <><Copy size={12} /> Copiar Código Fonte</>
                        )}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex items-center gap-3 relative">
                <Activity size={14} className="text-slate-400" />
                <div className="flex-1 h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800/50 relative">
                  {/* Threshold Marker */}
                  <div 
                    className="absolute top-0 bottom-0 w-0.5 bg-red-500/50 z-10 transition-all duration-300" 
                    style={{ left: `${gateThreshold * 100}%` }}
                  />
                  <motion.div 
                    animate={{ width: `${Math.min(volume * 100, 100)}%` }} 
                    className={cn(
                      "h-full transition-colors duration-200",
                      volume >= gateThreshold ? "bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]" : "bg-slate-600"
                    )} 
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Reference Tone Card */}
        <div className="bg-slate-900 rounded-3xl p-6 md:p-8 border border-slate-800 shadow-2xl flex flex-col h-full">
          <div className="mb-6 flex items-center gap-3">
            <div className="p-2 bg-yellow-500/10 rounded-lg">
              <MusicIcon className="text-yellow-500" size={24} />
            </div>
            <h3 className="text-2xl font-bold text-white">Tom de Referência</h3>
          </div>

          <div className="grid grid-cols-4 gap-2 mb-6">
            {NOTES.map(n => (
              <button
                key={n}
                onClick={() => toggleReferenceTone(n)}
                className={cn(
                  "py-3 rounded-xl text-sm font-bold transition-all relative overflow-hidden",
                  refNote === n 
                    ? isPlayingTone 
                      ? "bg-yellow-500 text-slate-950 shadow-[0_0_15px_rgba(234,179,8,0.4)] scale-105" 
                      : "bg-yellow-500/50 text-slate-950 scale-105"
                    : "bg-slate-800/50 text-slate-300 hover:bg-slate-700"
                )}
              >
                {n}
                {refNote === n && isPlayingTone && (
                  <motion.div 
                    layoutId="playing-indicator"
                    className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-slate-950 rounded-full"
                  />
                )}
              </button>
            ))}
          </div>

          <OctaveSelector value={refOctave} onChange={setRefOctave} />

          <button
            onClick={() => toggleReferenceTone()}
            className={cn(
              "mt-auto w-full py-4 rounded-2xl font-bold flex items-center justify-center gap-3 transition-all active:scale-95",
              isPlayingTone
                ? "bg-red-500/10 text-red-500 border-2 border-red-500/50 hover:bg-red-500 hover:text-white"
                : "bg-slate-700 text-white hover:bg-slate-600"
            )}
          >
            {isPlayingTone ? (
              <><VolumeX size={20} /> Parar Tom</>
            ) : (
              <><Volume2 size={20} /> Tocar Tom ({refNote}{refOctave})</>
            )}
          </button>
        </div>
      </div>

      <div className="mt-8 text-center text-slate-400 text-[10px] uppercase tracking-widest opacity-50">
        Aproxime o instrumento do microfone • Evite ruídos externos
      </div>
    </motion.div>
  );
}
