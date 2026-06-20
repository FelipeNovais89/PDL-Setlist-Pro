import { useState, useEffect, useRef, useCallback } from 'react';

export interface CustomSound {
  id: string;
  name: string;
  highDataUrl: string | null;
  lowDataUrl: string | null;
}

export function useMetronome() {
  const [bpm, setBpm] = useState(86);
  const [isPlaying, setIsPlaying] = useState(false);
  const [beatsPerMeasure, setBeatsPerMeasure] = useState(() => {
    return parseInt(localStorage.getItem('metronome_default_beats') || '4', 10);
  });
  const [currentBeat, setCurrentBeat] = useState(0);
  const [subdivision, setSubdivision] = useState(() => {
    return parseInt(localStorage.getItem('metronome_default_subdivision') || '1', 10);
  });
  const [beatStates, setBeatStates] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('metronome_default_beat_states');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [2, 1, 1, 1];
  });
  const [subdivisionStates, setSubdivisionStates] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('metronome_default_subdivision_states');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [1, 1, 1, 1];
  });
  const [volume, setVolumeState] = useState(1.0);
  const [soundType, setSoundTypeState] = useState<string>(() => {
    return localStorage.getItem('metronome_default_sound') || 'digital';
  });
  const [enablePerformanceAlerts, setEnablePerformanceAlerts] = useState(() => {
    return localStorage.getItem('metronome_perf_alerts') === 'true';
  });

  const defaultSounds: CustomSound[] = [
    { id: 'digital', name: 'Digital', highDataUrl: null, lowDataUrl: null },
    { id: 'woodblock', name: 'Madeira', highDataUrl: null, lowDataUrl: null },
    { id: 'classic', name: 'Clássico', highDataUrl: null, lowDataUrl: null }
  ];

  const [customSounds, setCustomSounds] = useState<CustomSound[]>(() => {
    try {
      const saved = localStorage.getItem('metronome_custom_sounds');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.length > 0) return parsed;
      }
      return defaultSounds;
    } catch (e) {
      return defaultSounds;
    }
  });

  const volumeRef = useRef(volume);
  const soundTypeRef = useRef(soundType);
  const bpmRef = useRef(bpm);
  const beatsPerMeasureRef = useRef(beatsPerMeasure);
  const subdivisionRef = useRef(subdivision);
  const beatStatesRef = useRef(beatStates);
  const subdivisionStatesRef = useRef(subdivisionStates);

  const setVolume = (v: number) => {
    setVolumeState(v);
    volumeRef.current = v;
  };

  const setSoundType = (t: string) => {
    setSoundTypeState(t);
    soundTypeRef.current = t;
  };

  const togglePerformanceAlerts = () => {
    const newVal = !enablePerformanceAlerts;
    setEnablePerformanceAlerts(newVal);
    localStorage.setItem('metronome_perf_alerts', newVal.toString());
  };

  const setBpmSafe = (newBpm: number) => {
    setBpm(newBpm);
    bpmRef.current = newBpm;
  };

  useEffect(() => {
    beatsPerMeasureRef.current = beatsPerMeasure;
  }, [beatsPerMeasure]);

  useEffect(() => {
    subdivisionRef.current = subdivision;
  }, [subdivision]);

  useEffect(() => {
    beatStatesRef.current = beatStates;
  }, [beatStates]);

  useEffect(() => {
    subdivisionStatesRef.current = subdivisionStates;
  }, [subdivisionStates]);

  const audioContextRef = useRef<AudioContext | null>(null);
  const customAudioBuffersRef = useRef<Record<string, { high: AudioBuffer | null, low: AudioBuffer | null }>>({});

  const loadCustomSoundBuffers = async (sounds: CustomSound[]) => {
    if (!audioContextRef.current) return;
    const ctx = audioContextRef.current;
    
    for (const sound of sounds) {
      if (!customAudioBuffersRef.current[sound.id]) {
        customAudioBuffersRef.current[sound.id] = { high: null, low: null };
      }
      
      if (sound.highDataUrl && !customAudioBuffersRef.current[sound.id].high) {
        try {
          const res = await fetch(sound.highDataUrl);
          const arrayBuffer = await res.arrayBuffer();
          const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
          customAudioBuffersRef.current[sound.id].high = audioBuffer;
        } catch (e) {
          console.error("Error loading high sound", e);
        }
      }
      
      if (sound.lowDataUrl && !customAudioBuffersRef.current[sound.id].low) {
        try {
          const res = await fetch(sound.lowDataUrl);
          const arrayBuffer = await res.arrayBuffer();
          const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
          customAudioBuffersRef.current[sound.id].low = audioBuffer;
        } catch (e) {
          console.error("Error loading low sound", e);
        }
      }
    }
  };

  useEffect(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    loadCustomSoundBuffers(customSounds);
  }, [customSounds]);

  const nextNoteTimeRef = useRef(0);
  const currentBeatRef = useRef(0);
  const workerRef = useRef<Worker | null>(null);
  const scheduleAheadTime = 0.15; // Increased look-ahead slightly for stability
  const visualSyncQueueRef = useRef<{ beat: number, time: number }[]>([]);

  useEffect(() => {
    setBeatStates(prev => {
      const newStates = [...prev];
      if (newStates.length < beatsPerMeasure) {
        for (let i = newStates.length; i < beatsPerMeasure; i++) {
          newStates.push(1);
        }
      } else if (newStates.length > beatsPerMeasure) {
        newStates.splice(beatsPerMeasure);
      }
      return newStates;
    });
    setSubdivisionStates(prev => {
      const newStates = [...prev];
      if (newStates.length < beatsPerMeasure) {
        for (let i = newStates.length; i < beatsPerMeasure; i++) {
          newStates.push(1);
        }
      } else if (newStates.length > beatsPerMeasure) {
        newStates.splice(beatsPerMeasure);
      }
      return newStates;
    });
  }, [beatsPerMeasure]);

  const toggleBeatState = (index: number) => {
    setBeatStates(prev => {
      const newStates = [...prev];
      newStates[index] = (newStates[index] + 1) % 3;
      return newStates;
    });
  };

  const toggleSubdivisionState = (index: number) => {
    setSubdivisionStates(prev => {
      const newStates = [...prev];
      newStates[index] = (newStates[index] + 1) % 3;
      return newStates;
    });
  };

  const playClick = (time: number, beatState: number, isSubdivision: boolean = false) => {
    if (!audioContextRef.current || beatState === 0) return;

    const ctx = audioContextRef.current;
    const gainNode = ctx.createGain();
    gainNode.connect(ctx.destination);

    const currentVolume = volumeRef.current;
    const currentSoundType = soundTypeRef.current;
    
    const buffers = customAudioBuffersRef.current[currentSoundType];
    if (buffers && (buffers.high || buffers.low)) {
      const buffer = (beatState === 2) ? buffers.high : buffers.low;
      const finalBuffer = buffer || buffers.high || buffers.low;
      
      if (finalBuffer) {
        const source = ctx.createBufferSource();
        source.buffer = finalBuffer;
        source.connect(gainNode);
        
        let volMultiplier = (isSubdivision && beatState !== 2) ? 0.5 : 1.0;
        gainNode.gain.setValueAtTime(currentVolume * volMultiplier, time);
        
        source.start(time);
        
        source.onended = () => {
          source.disconnect();
          gainNode.disconnect();
        };
        return;
      }
    }

    if (currentSoundType !== 'digital' && currentSoundType !== 'woodblock' && currentSoundType !== 'classic') {
      gainNode.disconnect();
      return;
    }

    const osc = ctx.createOscillator();
    osc.connect(gainNode);

    let freq = 0;
    let duration = 0.15;
    let volMultiplier = (isSubdivision && beatState !== 2) ? 0.5 : 1.0;

    if (currentSoundType === 'digital') {
      osc.type = 'sine';
      freq = beatState === 2 ? 2000 : 1200;
      duration = 0.05;
      
      gainNode.gain.setValueAtTime(0, time);
      gainNode.gain.linearRampToValueAtTime(currentVolume * volMultiplier, time + 0.001);
      gainNode.gain.exponentialRampToValueAtTime(0.001, time + duration);
    } else if (currentSoundType === 'woodblock') {
      osc.type = 'sine';
      freq = beatState === 2 ? 1400 : 1000;
      duration = 0.08;
      
      osc.frequency.setValueAtTime(freq, time);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.8, time + duration);
      
      gainNode.gain.setValueAtTime(0, time);
      gainNode.gain.linearRampToValueAtTime(currentVolume * volMultiplier * 1.5, time + 0.005);
      gainNode.gain.exponentialRampToValueAtTime(0.001, time + duration);
    } else if (currentSoundType === 'classic') {
      osc.type = 'sine';
      freq = beatState === 2 ? 1046.50 : 880.00;
      duration = 0.15;
      
      gainNode.gain.setValueAtTime(0, time);
      gainNode.gain.linearRampToValueAtTime(currentVolume * volMultiplier * 1.2, time + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.001, time + duration);
    }

    osc.frequency.value = freq;
    osc.start(time);
    osc.stop(time + duration);

    osc.onended = () => {
      osc.disconnect();
      gainNode.disconnect();
    };
  };

  const nextNote = () => {
    const secondsPerBeat = 60.0 / bpmRef.current;
    nextNoteTimeRef.current += secondsPerBeat / subdivisionRef.current;
    
    currentBeatRef.current++;
    if (currentBeatRef.current >= beatsPerMeasureRef.current * subdivisionRef.current) {
      currentBeatRef.current = 0;
    }
  };

  const scheduleNote = (beatNumber: number, time: number) => {
    const sub = subdivisionRef.current;
    const isSubdivision = beatNumber % sub !== 0;
    const mainBeatIndex = Math.floor(beatNumber / sub);
    
    // Add to visual sync queue instead of updating state here
    if (!isSubdivision) {
      visualSyncQueueRef.current.push({ beat: mainBeatIndex, time: time });
    }

    if (isSubdivision) {
      const subState = subdivisionStatesRef.current[mainBeatIndex];
      if (subState !== 0) {
        playClick(time, subState, true);
      }
    } else {
      playClick(time, beatStatesRef.current[mainBeatIndex]);
    }
  };

  const lastTickTimeRef = useRef(0);
  const lagDetectionThreshold = 100; // ms - anything over this delay is a noticeable hitch

  const scheduler = useCallback(() => {
    if (!audioContextRef.current) return;
    
    // Check for main thread lag
    const now = performance.now();
    if (lastTickTimeRef.current > 0) {
      const delta = now - lastTickTimeRef.current;
      // The worker interval is 25ms. If delta > 100ms, something blocked the main thread.
      if (delta > lagDetectionThreshold && isPlaying && enablePerformanceAlerts) {
        const delay = delta - 25;
        const analysis = delay > 500 ? "Crítico: Possível sobrecarga de CPU ou aba em hibernação." : "Moderado: Pequena trava na linha principal de execução (Main Thread).";
        
        // Trigger a custom event for the UI to catch
        window.dispatchEvent(new CustomEvent('metronome-lag-detected', { 
          detail: { 
            delay: Math.round(delay),
            analysis: analysis,
            timestamp: now
          } 
        }));
      }
    }
    lastTickTimeRef.current = now;
    
    while (nextNoteTimeRef.current < audioContextRef.current.currentTime + scheduleAheadTime) {
      // If we are significantly behind (e.g. initial start or extreme jitter), reset to current time
      if (nextNoteTimeRef.current < audioContextRef.current.currentTime - 0.1) {
        nextNoteTimeRef.current = audioContextRef.current.currentTime;
      }
      
      scheduleNote(currentBeatRef.current, nextNoteTimeRef.current);
      nextNote();
    }
  }, []);

  // Visual synchronization loop
  useEffect(() => {
    let animFrame: number;
    
    const updateVisuals = () => {
      if (isPlaying && audioContextRef.current) {
        const currentTime = audioContextRef.current.currentTime;
        
        while (visualSyncQueueRef.current.length > 0 && visualSyncQueueRef.current[0].time <= currentTime) {
          const beatInfo = visualSyncQueueRef.current.shift();
          if (beatInfo) {
            setCurrentBeat(beatInfo.beat);
          }
        }
      }
      animFrame = requestAnimationFrame(updateVisuals);
    };
    
    updateVisuals();
    return () => cancelAnimationFrame(animFrame);
  }, [isPlaying]);

  useEffect(() => {
    const workerCode = `
      let timerID = null;
      let interval = 25;

      self.onmessage = function(e) {
        if (e.data === "start") {
          timerID = setInterval(() => postMessage("tick"), interval);
        } else if (e.data === "stop") {
          clearInterval(timerID);
          timerID = null;
        } else if (e.data.interval) {
          interval = e.data.interval;
          if (timerID) {
            clearInterval(timerID);
            timerID = setInterval(() => postMessage("tick"), interval);
          }
        }
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    
    worker.onmessage = (e) => {
      if (e.data === "tick") {
        scheduler();
      }
    };
    
    workerRef.current = worker;
    
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [scheduler]);

  useEffect(() => {
    if (isPlaying) {
      if (audioContextRef.current?.state === 'suspended') {
        audioContextRef.current.resume();
      }
      
      // Reset synchronization
      visualSyncQueueRef.current = [];
      nextNoteTimeRef.current = audioContextRef.current!.currentTime + 0.05;
      currentBeatRef.current = 0;
      setCurrentBeat(0);
      workerRef.current?.postMessage("start");
    } else {
      workerRef.current?.postMessage("stop");
      // Clear visual state when stopped
      setCurrentBeat(0);
      visualSyncQueueRef.current = [];
    }
  }, [isPlaying]);

  const togglePlay = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      loadCustomSoundBuffers(customSounds);
    }
    setIsPlaying(!isPlaying);
  };

  const start = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      loadCustomSoundBuffers(customSounds);
    }
    setIsPlaying(true);
  };

  const stop = () => {
    setIsPlaying(false);
  };

  const saveDefaults = () => {
    localStorage.setItem('metronome_default_beats', beatsPerMeasure.toString());
    localStorage.setItem('metronome_default_subdivision', subdivision.toString());
    localStorage.setItem('metronome_default_beat_states', JSON.stringify(beatStates));
    localStorage.setItem('metronome_default_subdivision_states', JSON.stringify(subdivisionStates));
  };

  return {
    bpm,
    setBpm: setBpmSafe,
    isPlaying,
    setIsPlaying,
    togglePlay,
    start,
    stop,
    beatsPerMeasure,
    setBeatsPerMeasure,
    currentBeat,
    subdivision,
    setSubdivision,
    beatStates,
    toggleBeatState,
    subdivisionStates,
    toggleSubdivisionState,
    volume,
    setVolume,
    soundType,
    setSoundType,
    customSounds,
    setCustomSounds,
    saveDefaults,
    enablePerformanceAlerts,
    togglePerformanceAlerts
  };
}
