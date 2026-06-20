import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from "react";
import { GroupSelectionScreen } from "./components/GroupSelectionScreen";
import { GroupModal } from "./components/GroupModal";
import { UserProfileModal } from "./components/UserProfileModal";
import { 
  LogOut, 
  ChevronDown,
  Music, 
  Plus, 
  Save, 
  Trash2, 
  ChevronUp, 
  Eye, 
  Search, 
  Database, 
  FileText, 
  Edit2,
  Home as HomeIcon,
  Menu,
  X,
  Maximize2,
  Download,
  RefreshCw,
  Image as ImageIcon,
  Check,
  AlertCircle,
  Settings,
  Timer,
  Mic,
  Square,
  Play,
  Pause,
  Clock,
  MapPin,
  Store,
  GripVertical,
  PanelLeft,
  PanelLeftClose,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Key,
  Calendar as CalendarIcon,
  Undo2,
  Redo2,
  Copy,
  Star,
  Brain,
  Guitar,
  BookOpen,
  Trophy,
  History as HistoryIcon,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Minus,
  LayoutGrid,
  Library,
  Users,
  UserPlus,
  Music2,
  Bell,
  User as UserIcon
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Song, Setlist, Block, SetlistItem, Evaluation, SongRatings, BlockEvaluation, BlockRatings, SavedSubBlock, Grupo, Membro, Solicitacao, UserProfile } from "./types";
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth, db, runWithFirestoreRetry } from "./services/firebase";
import { getDoc, doc, setDoc, arrayUnion } from "firebase/firestore";
import { api } from "./services/api";
import { gemini } from "./services/gemini";
import { MAJOR_TONES, MINOR_TONES, TONE_OPTIONS } from "./constants";
import { transposeChordText, stripChordMarkers } from "./lib/musicUtils";
import { exportToPDF } from "./lib/pdfUtils";
import { cn, getInitials } from "./lib/utils";
import toast, { Toaster } from "react-hot-toast";
import { FitText } from "./components/FitText";
import { MemberManagementModal } from "./components/MemberManagementModal";
import { AgendaScreen } from "./components/AgendaScreen";
import { Metronome } from "./components/Metronome";
import { useMetronome } from "./hooks/useMetronome";
import { Tuner } from "./components/Tuner";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, BarChart, Bar, Cell, PieChart, Pie } from 'recharts';
import { SongHistoryRecord } from "./types";

// --- Contexts ---
interface Permissions {
  setlists: { create: () => boolean; edit: () => boolean; delete: () => boolean; visualize: () => boolean; };
  songs: { create: () => boolean; edit: () => boolean; delete: () => boolean; visualize: () => boolean; };
  subBlocks: { create: () => boolean; edit: () => boolean; delete: () => boolean; visualize: () => boolean; };
  group: { manage: () => boolean; viewMembers: () => boolean; };
  evaluations: { create: () => boolean; editOwn: () => boolean; viewAll: () => boolean; visualize: () => boolean; };
}

const PermissionContext = createContext<Permissions | null>(null);

const usePermissions = (): Permissions => {
  const context = useContext(PermissionContext);
  if (!context) {
    // Return a dummy permissions object that denies everything
    return {
      setlists: { create: () => false, edit: () => false, delete: () => false, visualize: () => false },
      songs: { create: () => false, edit: () => false, delete: () => false, visualize: () => false },
      subBlocks: { create: () => false, edit: () => false, delete: () => false, visualize: () => false },
      group: { manage: () => false, viewMembers: () => false },
      evaluations: { create: () => false, editOwn: () => false, viewAll: () => false, visualize: () => false }
    };
  }
  return context;
};

// --- Constants ---
const PDL_GROUP_ID = "pdl-default";
const PDL_GROUP_NAME = "PDL - Pagode do Vale";

// --- Helper ---
const getSetlistBadge = (dateStr: string) => {
  if (!dateStr) return { label: "Pendente", color: "bg-slate-500" };
  const date = new Date(dateStr);
  const now = new Date();
  now.setHours(0,0,0,0);
  date.setHours(0,0,0,0);
  
  if (date < now) return { label: "Encerrado", color: "bg-green-500/20 text-green-500 border-green-500/30" };
  if (date.getTime() === now.getTime()) return { label: "Hoje", color: "bg-yellow-500/20 text-yellow-500 border-yellow-500/30" };
  return { label: "Agendado", color: "bg-blue-500/20 text-blue-500 border-blue-500/30" };
};

export const renderContentWithBoldChords = (content: string, originalKey: string, currentKey: string, showChords: boolean = true) => {
  const transposed = transposeChordText(content || "", originalKey || "C", currentKey || "C");
  const lines = transposed.split("\n");
  
  return lines.map((line, i) => {
    if (line.startsWith("|")) {
      if (!showChords) return null;
      return <span key={i} className="font-bold block text-black">{line.slice(1)}</span>;
    }
    if (line.startsWith("T|")) {
      if (!showChords) return null;
      const tabContent = line.slice(2);
      const parts = tabContent.split(/(\[ERR:[^\]]+\])/);
      return (
        <span key={i} className="font-bold block text-black">
          {parts.map((part, pi) => {
            if (part.startsWith("[ERR:")) {
              const original = part.slice(5, -1);
              return <span key={pi} className="text-red-600 underline decoration-wavy" title="Nota fora do alcance">{original}</span>;
            }
            return <span key={pi}>{part}</span>;
          })}
        </span>
      );
    }
    return <span key={i} className="block min-h-[1.5rem]">{line}</span>;
  });
};

function StarRating({ value, onChange, readonly = false }: { value: number, onChange?: (val: number) => void, readonly?: boolean }) {
  const stars = [1, 2, 3, 4, 5];
  
  const handleClick = (star: number, e: React.MouseEvent) => {
    if (readonly || !onChange) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const isHalf = x < rect.width / 2;
    onChange(star - (isHalf ? 0.5 : 0));
  };

  return (
    <div className="flex items-center gap-1">
      <div className="flex">
        {stars.map((star) => {
          const fillAmount = Math.max(0, Math.min(1, value - (star - 1)));
          return (
            <div 
              key={star} 
              className={cn("relative cursor-pointer transition-transform hover:scale-110", readonly && "cursor-default hover:scale-100")}
              onClick={(e) => handleClick(star, e)}
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6">
                <defs>
                  <linearGradient id={`star-grad-${star}-${value}`}>
                    <stop offset="0%" stopColor={fillAmount >= 0.5 ? "#EAB308" : "#334155"} />
                    <stop offset="50%" stopColor={fillAmount >= 0.5 ? "#EAB308" : "#334155"} />
                    <stop offset="50%" stopColor={fillAmount >= 1 ? "#EAB308" : "#334155"} />
                    <stop offset="100%" stopColor={fillAmount >= 1 ? "#EAB308" : "#334155"} />
                  </linearGradient>
                </defs>
                <path 
                  fill={`url(#star-grad-${star}-${value})`}
                  d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" 
                />
              </svg>
            </div>
          );
        })}
      </div>
      <span className="text-sm font-bold text-slate-300 ml-1">{value.toFixed(1)}</span>
    </div>
  );
}

function EvaluationSection({ 
  songId, 
  onRatingUpdate,
  expectedRating
}: { 
  songId: string, 
  onRatingUpdate?: () => void,
  expectedRating?: number | null
}) {
  const can = usePermissions();
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'evaluate' | 'history'>('evaluate');
  const [history, setHistory] = useState<SongHistoryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  
  const [evalData, setEvalData] = useState<Partial<Evaluation>>({
    conhecimento: 0,
    ensaio: 0,
    show: 0,
    comentarioConhecimento: "",
    comentarioEnsaio: "",
    comentarioShow: ""
  });
  const [ratings, setRatings] = useState<SongRatings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    const data = await api.getSongHistory(songId);
    setHistory(data);
    setLoadingHistory(false);
  }, [songId]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [r, e] = await Promise.all([
        api.getSongRatings(songId),
        api.getUserEvaluation(songId)
      ]);
      setRatings(r);
      if (e) setEvalData(e);
      else setEvalData({
        conhecimento: 0,
        ensaio: 0,
        show: 0,
        comentarioConhecimento: "",
        comentarioEnsaio: "",
        comentarioShow: ""
      });
      setLoading(false);
    };
    load();
    if (activeTab === 'history') loadHistory();
  }, [songId, activeTab, loadHistory]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const response = await api.saveEvaluation(songId, evalData);
      toast.success("Avaliação salva!");
      
      if (response.dataProximoLembrete) {
        const nextDate = new Date(response.dataProximoLembrete);
        const diff = Math.ceil((nextDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        toast.success(`Próximo lembrete em ${diff} dias`, { icon: '🔔' });
      }

      const r = await api.getSongRatings(songId);
      setRatings(r);
      if (onRatingUpdate) onRatingUpdate();
      if (activeTab === 'history') loadHistory();
    } catch (e) {
      toast.error("Erro ao salvar avaliação");
    } finally {
      setSaving(false);
    }
  };

  const chartData = useMemo(() => {
    // Reverse historical data for chart (oldest to newest)
    return [...history].reverse().map(h => ({
      data: h.data?.toDate ? h.data.toDate().toLocaleDateString() : new Date(h.data).toLocaleDateString(),
      conhecimento: h.conhecimento,
      ensaio: h.ensaio,
      show: h.show,
      media: h.mediaGeral
    }));
  }, [history]);

  if (loading) return <div className="py-8 text-center text-slate-500 animate-pulse">Carregando avaliações...</div>;

  return (
    <div id="avaliacoes-section" className="pt-6 border-t border-slate-800">
      <div 
        className="flex items-center justify-between cursor-pointer hover:bg-slate-800/30 p-3 rounded-xl transition-colors mb-2"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-4">
          <h4 className="text-sm font-bold text-yellow-500 uppercase tracking-widest flex items-center gap-2">
            <Star size={18} fill="currentColor" /> AVALIAÇÕES
          </h4>
          {!isExpanded && (
            <div className="flex items-center gap-3 animate-in fade-in slide-in-from-left-2 duration-300">
               <div className="flex items-center gap-2 bg-slate-800/50 py-1 px-3 rounded-lg border border-slate-700">
                 <span className="text-[10px] text-slate-400 uppercase font-black tracking-widest">Geral:</span>
                 <div className="scale-75 origin-left">
                   <StarRating value={ratings?.geral || 0} readonly />
                 </div>
               </div>
               <span className="text-[10px] text-slate-500 font-bold">
                 {ratings?.totalVotos || 0} votos
               </span>
            </div>
          )}
        </div>
        <div className="text-slate-500 bg-slate-800/50 p-1.5 rounded-lg border border-slate-700">
          {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-6 pt-4 overflow-hidden"
          >
            {/* Tabs */}
            <div className="flex gap-4 border-b border-slate-800 px-2 mb-4">
              <button 
                onClick={() => setActiveTab('evaluate')}
                className={cn(
                  "pb-2 text-xs font-black uppercase tracking-widest transition-all border-b-2",
                  activeTab === 'evaluate' ? "border-yellow-500 text-yellow-400" : "border-transparent text-slate-500 hover:text-slate-300"
                )}
              >
                Avaliar
              </button>
              <button 
                onClick={() => setActiveTab('history')}
                className={cn(
                  "pb-2 text-xs font-black uppercase tracking-widest transition-all border-b-2",
                  activeTab === 'history' ? "border-yellow-500 text-yellow-400" : "border-transparent text-slate-500 hover:text-slate-300"
                )}
              >
                Histórico
              </button>
            </div>

            {activeTab === 'evaluate' ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Conhecimento */}
                  <div className="space-y-3 p-4 bg-slate-900/50 border border-slate-800 rounded-2xl">
                    <div className="flex items-center gap-2 text-slate-300">
                      <BookOpen size={18} />
                      <span className="text-xs font-bold uppercase">Conhecimento</span>
                    </div>
                    <StarRating value={evalData.conhecimento || 0} onChange={(v) => setEvalData(p => ({ ...p, conhecimento: v }))} />
                    <textarea 
                      placeholder="Comentário..."
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-yellow-500 min-h-[80px] resize-none"
                      value={evalData.comentarioConhecimento}
                      onChange={(e) => setEvalData(p => ({ ...p, comentarioConhecimento: e.target.value }))}
                    />
                  </div>

                  {/* Ensaio */}
                  <div className="space-y-3 p-4 bg-slate-900/50 border border-slate-800 rounded-2xl">
                    <div className="flex items-center gap-2 text-slate-300">
                      <Guitar size={18} />
                      <span className="text-xs font-bold uppercase">Ensaio</span>
                    </div>
                    <StarRating value={evalData.ensaio || 0} onChange={(v) => setEvalData(p => ({ ...p, ensaio: v }))} />
                    <textarea 
                      placeholder="Comentário..."
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-yellow-500 min-h-[80px] resize-none"
                      value={evalData.comentarioEnsaio}
                      onChange={(e) => setEvalData(p => ({ ...p, comentarioEnsaio: e.target.value }))}
                    />
                  </div>

                  {/* Show */}
                  <div className="space-y-3 p-4 bg-slate-900/50 border border-slate-800 rounded-2xl">
                    <div className="flex items-center gap-2 text-slate-300">
                      <Mic size={18} />
                      <span className="text-xs font-bold uppercase">Show</span>
                    </div>
                    <StarRating value={evalData.show || 0} onChange={(v) => setEvalData(p => ({ ...p, show: v }))} />
                    <textarea 
                      placeholder="Comentário..."
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-yellow-500 min-h-[80px] resize-none"
                      value={evalData.comentarioShow}
                      onChange={(e) => setEvalData(p => ({ ...p, comentarioShow: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="pt-4 flex flex-col md:flex-row items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2 bg-slate-800/50 py-2 px-4 rounded-xl border border-slate-700">
                      <span className="text-xs text-slate-400 uppercase font-black tracking-widest">Geral:</span>
                      <StarRating value={ratings?.geral || 0} readonly />
                    </div>
                    {expectedRating !== undefined && expectedRating !== null && (
                      <div className="flex items-center gap-2 bg-blue-500/10 py-2 px-4 rounded-xl border border-blue-500/30">
                        <span className="text-xs text-blue-400 uppercase font-black tracking-widest">Esperado:</span>
                        <div className="scale-75 origin-left">
                          <StarRating value={expectedRating} readonly />
                        </div>
                        <span className="text-xs font-bold text-blue-400">{expectedRating.toFixed(1)}</span>
                      </div>
                    )}
                    <span className="text-[10px] bg-slate-800 px-3 py-1.5 rounded-lg text-slate-400 font-bold border border-slate-700">
                      {ratings?.totalVotos || 0} membros
                    </span>
                  </div>
                  <button 
                    onClick={handleSave}
                    disabled={saving}
                    className="w-full md:w-auto bg-yellow-500 hover:bg-yellow-400 disabled:bg-slate-700 text-slate-950 font-bold px-8 py-3 rounded-2xl transition-all shadow-lg shadow-yellow-500/20 active:scale-95 flex items-center justify-center gap-2"
                  >
                    {saving ? <RefreshCw size={20} className="animate-spin" /> : <Save size={20} />}
                    Salvar Avaliação
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-8">
                {/* Evolution Chart */}
                <div className="bg-slate-900/50 border border-slate-800 rounded-3xl p-6">
                   <h5 className="text-xs font-black uppercase text-slate-500 tracking-widest mb-6 text-center">Evolução Histórica</h5>
                   <div className="h-64 w-full">
                     {history.length < 2 ? (
                       <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                         Avalie mais vezes para ver a evolução
                       </div>
                     ) : (
                       <ResponsiveContainer width="100%" height="100%">
                         <LineChart data={chartData}>
                           <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                           <XAxis dataKey="data" stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                           <YAxis domain={[0, 5]} stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                           <Tooltip 
                             contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px' }}
                             itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                             labelStyle={{ color: '#94a3b8', fontSize: '10px', marginBottom: '4px', textTransform: 'uppercase' }}
                           />
                           {ratings?.geral && (
                              <ReferenceLine y={ratings.geral} stroke="#eab308" strokeDasharray="3 3" label={{ position: 'right', value: 'Média', fill: '#eab308', fontSize: 10 }} />
                           )}
                           <Line type="monotone" dataKey="conhecimento" name="Conhecimento" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                           <Line type="monotone" dataKey="ensaio" name="Ensaio" stroke="#eab308" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                           <Line type="monotone" dataKey="show" name="Show" stroke="#22c55e" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                         </LineChart>
                       </ResponsiveContainer>
                     )}
                   </div>
                </div>

                {/* History List */}
                <div className="space-y-4">
                  <h5 className="text-xs font-black uppercase text-slate-500 tracking-widest mb-4">Registros Recentes</h5>
                  {loadingHistory ? (
                    <div className="py-8 text-center text-slate-500 animate-pulse">Carregando histórico...</div>
                  ) : history.length === 0 ? (
                    <div className="py-8 text-center text-slate-500 italic">Nenhuma avaliação registrada.</div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4">
                      {history.map((record, idx) => (
                        <div key={record.id || idx} className="bg-slate-800/30 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center font-bold text-slate-300 text-xs">
                                {record.userName.charAt(0)}
                              </div>
                              <div>
                                <p className="text-sm font-bold text-slate-200">{record.userName}</p>
                                <p className="text-[10px] text-slate-500">
                                  {record.data?.toDate ? record.data.toDate().toLocaleString() : new Date(record.data).toLocaleString()}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 bg-yellow-500/10 px-2 py-1 rounded-lg border border-yellow-500/20">
                              <Star size={10} className="text-yellow-500" fill="currentColor" />
                              <span className="text-[10px] font-bold text-yellow-500">{record.mediaGeral.toFixed(1)}</span>
                            </div>
                          </div>
                          
                          <div className="grid grid-cols-3 gap-2">
                             <div className="flex flex-col items-center p-2 bg-slate-900/50 rounded-xl">
                               <span className="text-[8px] uppercase text-slate-500 font-bold">Conhecimento</span>
                               <span className="text-xs font-bold text-blue-400">{record.conhecimento}</span>
                             </div>
                             <div className="flex flex-col items-center p-2 bg-slate-900/50 rounded-xl">
                               <span className="text-[8px] uppercase text-slate-500 font-bold">Ensaio</span>
                               <span className="text-xs font-bold text-yellow-500">{record.ensaio}</span>
                             </div>
                             <div className="flex flex-col items-center p-2 bg-slate-900/50 rounded-xl">
                               <span className="text-[8px] uppercase text-slate-500 font-bold">Show</span>
                               <span className="text-xs font-bold text-green-500">{record.show}</span>
                             </div>
                          </div>

                          {record.comentario && (
                            <p className="text-xs text-slate-400 italic bg-slate-900/30 p-2 rounded-lg">
                              "{record.comentario}"
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ToneSelector({ value, onChange, originalTone }: { value: string, onChange: (val: string) => void, originalTone?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [showMinor, setShowMinor] = useState(value?.endsWith("m") || false);
  
  const isRestricted = !!originalTone;
  const restrictedType = originalTone?.endsWith("m") ? "menor" : "maior";
  const isMinor = isRestricted ? restrictedType === "menor" : showMinor;
  const options = isMinor ? MINOR_TONES : MAJOR_TONES;

  useEffect(() => {
    if (value) {
      setShowMinor(value.endsWith("m"));
    }
  }, [value]);

  return (
    <>
      <button 
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-left flex justify-between items-center focus:outline-none focus:ring-2 focus:ring-yellow-500"
      >
        <span>{value || "Selecione..."}</span>
        <ChevronDown size={16} />
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={e => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-xs rounded-2xl overflow-hidden flex flex-col max-h-[70vh]"
          >
            <div className="p-4 border-b border-slate-800 flex flex-col gap-3 bg-slate-950">
              <div className="flex justify-between items-center">
                <h3 className="font-bold">Selecione o Tom</h3>
                <button onClick={() => setIsOpen(false)} className="p-1 hover:bg-slate-800 rounded"><X size={18}/></button>
              </div>
              {!isRestricted && (
                <div className="flex items-center justify-center gap-3 bg-slate-900 p-2 rounded-lg">
                  <span className={cn("text-xs font-bold transition-colors", !showMinor ? "text-yellow-400" : "text-slate-300")}>Maior</span>
                  <button 
                    type="button"
                    onClick={() => setShowMinor(!showMinor)}
                    className="w-12 h-6 rounded-full bg-slate-600 relative transition-colors"
                  >
                    <div className={cn("w-4 h-4 rounded-full bg-yellow-400 absolute top-1 transition-transform", showMinor ? "translate-x-7" : "translate-x-1")} />
                  </button>
                  <span className={cn("text-xs font-bold transition-colors", showMinor ? "text-yellow-400" : "text-slate-300")}>Menor</span>
                </div>
              )}
            </div>
            <div className="overflow-y-auto flex-1 custom-scrollbar p-2">
              <div className="flex flex-col gap-1">
                {options.map(t => (
                  <button
                    key={t}
                    onClick={() => { onChange(t); setIsOpen(false); }}
                    className={cn(
                      "py-3 px-4 rounded-xl text-center font-bold transition-all",
                      value === t ? "bg-yellow-500 text-slate-950" : "hover:bg-slate-800 text-slate-100"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}

function MultiSelectDropdown({ label, options, selected, onChange }: { label: string, options: string[], selected: string[], onChange: (val: string[]) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = options.filter(o => o.toLowerCase().includes(search.toLowerCase()));

  const toggle = (opt: string) => {
    if (selected.includes(opt)) onChange(selected.filter(x => x !== opt));
    else onChange([...selected, opt]);
  };

  return (
    <div className="relative flex-1 min-w-[150px]">
      <label className="block text-xs text-slate-300 mb-1 uppercase font-bold tracking-wider">{label}</label>
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-left flex justify-between items-center">
        <span className="truncate">{selected.length === 0 ? "Todos" : `${selected.length} selecionados`}</span>
        <ChevronDown size={16} />
      </button>
      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute top-full left-0 right-0 mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-50 max-h-60 flex flex-col">
            <div className="p-2 border-b border-slate-700 flex items-center gap-2">
              <input type="text" placeholder="Buscar..." value={search} onChange={e => setSearch(e.target.value)} className="flex-1 bg-slate-900 rounded px-2 py-1 text-sm focus:outline-none" />
              {selected.length > 0 && (
                <button 
                  type="button"
                  onClick={() => onChange([])}
                  className="text-[10px] uppercase font-bold text-red-400 hover:text-red-300 px-1"
                >
                  Limpar
                </button>
              )}
            </div>
            <div className="overflow-y-auto p-2 flex-1 custom-scrollbar">
              {filtered.map(opt => (
                <label key={opt} className="flex items-center gap-2 p-2 hover:bg-slate-700 rounded cursor-pointer">
                  <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggle(opt)} className="rounded text-yellow-500 focus:ring-yellow-500 bg-slate-900 border-slate-700" />
                  <span className="text-sm">{opt}</span>
                </label>
              ))}
              {filtered.length === 0 && <p className="text-xs text-slate-300 p-2 text-center">Nenhum encontrado</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// --- Types ---
// Types imported from types.ts

// --- Utils ---

const calculateTotalTime = (blocks: Block[] | undefined) => {
  if (!blocks) return "00:00";
  let totalSeconds = 0;
  blocks.forEach((block, idx) => {
    // Add items duration
    block.items.forEach(item => {
      if (item.duration) {
        const parts = item.duration.split(':');
        if (parts.length === 2) {
          const min = parseInt(parts[0]) || 0;
          const sec = parseInt(parts[1]) || 0;
          totalSeconds += (min * 60) + sec;
        }
      }
    });
    // Add block interval
    if (block.interval && idx < blocks.length - 1) {
      const parts = block.interval.split(':');
      if (parts.length === 2) {
        const min = parseInt(parts[0]) || 0;
        const sec = parseInt(parts[1]) || 0;
        totalSeconds += (min * 60) + sec;
      }
    }
  });
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

const calculateSongCount = (blocks: Block[] | undefined) => {
  if (!blocks) return 0;
  return blocks.reduce((acc, block) => acc + block.items.filter(i => i.type === 'music').length, 0);
};

export const getSubBlocks = (items: SetlistItem[]) => {
  const subBlocks: { items: SetlistItem[], firstItemIdx: number }[] = [];
  let currentItems: SetlistItem[] = [];
  let firstIdx = -1;
  
  items.forEach((item, idx) => {
    if (item.type === "pause") {
      if (currentItems.length > 0) {
        subBlocks.push({ items: currentItems, firstItemIdx: firstIdx });
        currentItems = [];
        firstIdx = -1;
      }
    } else {
      if (firstIdx === -1) firstIdx = idx;
      currentItems.push(item);
    }
  });
  
  if (currentItems.length > 0) {
    subBlocks.push({ items: currentItems, firstItemIdx: firstIdx });
  }
  
  return subBlocks;
};

function HistoryChartModal({ song, onClose }: { song: Song, onClose: () => void }) {
  const can = usePermissions();
  const [history, setHistory] = useState<SongHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadHistory = async () => {
      const data = await api.getSongHistory(song.id);
      // Recorte os dados para mostrar evolução cronológica (antigo -> novo)
      const sortedData = [...data].reverse();
      setHistory(sortedData);
      setLoading(false);
    };
    loadHistory();
  }, [song.id]);

  const chartData = useMemo(() => {
    return history.map(h => ({
      data: h.data?.toDate ? h.data.toDate().toLocaleDateString() : new Date(h.data).toLocaleDateString(),
      media: h.mediaGeral
    }));
  }, [history]);

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl"
      >
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-xl font-bold text-white">Evolução: {song.title}</h3>
            <p className="text-sm text-slate-400">Mediana atual: <span className="text-yellow-400 font-bold">{song.medianaHistorica || 0}</span></p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-400"><X size={20} /></button>
        </div>

        <div className="h-64 w-full bg-slate-950/50 rounded-xl p-4 border border-slate-800">
          {loading ? (
            <div className="h-full flex items-center justify-center text-slate-500">
              <RefreshCw size={24} className="animate-spin mr-2" />
              Carregando gráfico...
            </div>
          ) : history.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="data" stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 5]} stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '8px' }}
                  itemStyle={{ color: '#eab308' }}
                  labelStyle={{ color: '#94a3b8', fontSize: '12px', marginBottom: '4px' }}
                />
                <Line 
                  type="monotone" 
                  dataKey="media" 
                  name="Média Geral"
                  stroke="#eab308" 
                  strokeWidth={3} 
                  dot={{ fill: '#eab308', r: 4 }} 
                  activeDot={{ r: 6, stroke: '#eab308', strokeWidth: 2, fill: '#0f172a' }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-slate-500 italic flex-col gap-2">
              <HistoryIcon size={32} className="opacity-20" />
              Nenhum histórico disponível para esta música.
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-end">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-all"
          >
            Fechar
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function ReminderBanner({ songs, onVerMusicas }: { songs: Song[], onVerMusicas: () => void }) {
  const can = usePermissions();
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen || songs.length === 0) return null;

  return (
    <motion.div 
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-yellow-500/10 border border-yellow-500/20 rounded-2xl p-4 mb-8 flex flex-col sm:flex-row items-center justify-between gap-4"
    >
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 bg-yellow-500 rounded-full flex items-center justify-center text-slate-950 shrink-0">
          <Bell size={24} />
        </div>
        <div>
          <h4 className="font-bold text-white leading-tight">{songs.length} músicas precisam de ensaio!</h4>
          <p className="text-sm text-slate-400">Baseado na sua evolução e medidana histórica.</p>
        </div>
      </div>
      <div className="flex items-center gap-2 w-full sm:w-auto">
        <button 
          onClick={onVerMusicas}
          className="flex-1 sm:flex-initial px-6 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all text-sm"
        >
          Ver músicas
        </button>
        <button 
          onClick={() => setIsOpen(false)}
          className="flex-1 sm:flex-initial px-6 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-all text-sm"
        >
          Dispensar
        </button>
      </div>
    </motion.div>
  );
}

// --- Components ---

export default function App() {
  const [screen, setScreen] = useState<"home" | "editor" | "database" | "settings" | "metronome" | "tuner" | "block-bank" | "agenda">("home");
  const [songs, setSongs] = useState<Song[]>([]);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [savedSubBlocks, setSavedSubBlocks] = useState<SavedSubBlock[]>([]);
  const [currentSetlistName, setCurrentSetlistName] = useState("Pagode do LEC");
  const [currentSetlistDate, setCurrentSetlistDate] = useState("");
  const [currentSetlistId, setCurrentSetlistId] = useState<string | null>(null);
  const [currentSetlistLocation, setCurrentSetlistLocation] = useState("");
  const [currentSetlistVenueName, setCurrentSetlistVenueName] = useState("");
  const [currentSetlistStartTime, setCurrentSetlistStartTime] = useState("");
  const [currentSetlistEndTime, setCurrentSetlistEndTime] = useState("");
  const [blocks, setBlocks] = useState<Block[]>([{ name: "Bloco 1", items: [] }]);
  const [selectedItem, setSelectedItem] = useState<{ blockIdx: number; itemIdx: number } | null>(null);
  const [selectedBlockIdx, setSelectedBlockIdx] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [aiModel, setAiModel] = useState(() => localStorage.getItem("pdl_ai_model") || "gemini-1.5-flash");
  const [customApiKey, setCustomApiKey] = useState(() => localStorage.getItem("pdl_custom_api_key") || "");
  const [autoSaveInterval, setAutoSaveInterval] = useState(() => parseInt(localStorage.getItem("pdl_autosave_interval") || "5", 10));
  const [uiScale, setUiScale] = useState(() => parseInt(localStorage.getItem("pdl_ui_scale") || "100", 10));
  const [obsScale, setObsScale] = useState(() => parseInt(localStorage.getItem("pdl_obs_scale") || "100", 10));
  const [songRatings, setSongRatings] = useState<Record<string, SongRatings>>({});
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [activeGroup, setActiveGroup] = useState<Grupo | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(localStorage.getItem('activeGroupId'));
  const [meusGrupos, setMeusGrupos] = useState<Grupo[]>([]);
  const [initializingGroup, setInitializingGroup] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [overdueSongs, setOverdueSongs] = useState<Song[]>([]);
  const [historySong, setHistorySong] = useState<Song | null>(null);
  const [isGroupPopupOpen, setIsGroupPopupOpen] = useState(false);
  const [isEditGroupModalOpen, setIsEditGroupModalOpen] = useState(false);
  const [isAdminOfCurrentGroup, setIsAdminOfCurrentGroup] = useState(false);
  const [adminGroups, setAdminGroups] = useState<Grupo[]>([]);
  const [pendingSolicitacoes, setPendingSolicitacoes] = useState<Solicitacao[]>([]);
  const [isMemberManagementOpen, setIsMemberManagementOpen] = useState(false);
  const [userRole, setUserRole] = useState<'adm' | 'membro' | 'editor' | 'visualizador' | 'convidado' | null>(null);
  const [isAccessExpired, setIsAccessExpired] = useState(false);
  const [memberInfo, setMemberInfo] = useState<Membro | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isUserProfileModalOpen, setIsUserProfileModalOpen] = useState(false);
  const [editingProfileInfo, setEditingProfileInfo] = useState<{ displayName: string, photoURL: string }>({ displayName: "", photoURL: "" });

  // --- Diagnostic Logs & Migration ---
  useEffect(() => {
    if (user) {
      console.log(`[Diagnostic] App Context Updated:
        User: ${user.email} (UID: ${user.uid})
        Active Group ID: ${activeGroupId || 'None'}
        User Role: ${userRole || 'Guest/Loading'}
        Active Group Total Members: ${activeGroup?.totalMembros || 0}
      `);
    }
  }, [user, activeGroupId, userRole, activeGroup]);

  useEffect(() => {
    const runMigration = async () => {
      if (user && userRole === 'adm' && activeGroupId === PDL_GROUP_ID && activeGroup && !activeGroup.migracaoGrupoFeita) {
        console.log("[Diagnostic] One-time migration required for group:", activeGroupId);
        try {
          await api.migrateLegacyDataToGroup(activeGroupId);
          await api.updateGrupo(activeGroupId, { migracaoGrupoFeita: true });
          toast.success("Migração de dados do grupo PDL concluída!");
          loadData();
        } catch (err) {
          console.error("[Diagnostic] Migration failed:", err);
          toast.error("Falha na migração de dados antigos");
        }
      }
    };
    runMigration();
  }, [user, userRole, activeGroupId, activeGroup]);

  // Permission helpers
  const can = {
    setlists: {
      create: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      edit: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      delete: () => ['adm', 'membro'].includes(userRole || ''),
      visualize: () => !!userRole,
    },
    songs: {
      create: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      edit: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      delete: () => ['adm'].includes(userRole || ''),
      visualize: () => !!userRole,
    },
    subBlocks: {
      create: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      edit: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      delete: () => ['adm'].includes(userRole || ''),
      visualize: () => !!userRole,
    },
    group: {
      manage: () => userRole === 'adm',
      viewMembers: () => ['adm', 'membro'].includes(userRole || ''),
    },
    evaluations: {
      create: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      editOwn: () => ['adm', 'membro', 'editor'].includes(userRole || ''),
      viewAll: () => userRole === 'adm',
      visualize: () => ['adm', 'membro', 'editor', 'visualizador'].includes(userRole || ''),
    }
  };

  const getUnauthorizedMessage = () => 'Você não tem permissão para realizar esta ação';

  const checkPermission = (allowed: boolean) => {
    if (!allowed) {
      toast.error(getUnauthorizedMessage());
      return false;
    }
    return true;
  };

  const refreshSongRatings = useCallback(async (songId: string) => {
    const ratings = await api.getSongRatings(songId);
    setSongRatings(prev => ({ ...prev, [songId]: ratings }));
  }, []);

  useEffect(() => {
    if (screen === "editor" && blocks.length > 0) {
      const songIds = Array.from(new Set(blocks.flatMap(b => b.items.filter(i => i.type === "music" && i.id).map(i => i.id as string))));
      songIds.forEach(id => {
        if (!songRatings[id]) {
          refreshSongRatings(id);
        }
      });
    }
  }, [screen, blocks, refreshSongRatings, songRatings]);

  useEffect(() => {
    if (user) {
      const unsubscribe = api.subscribeToUserProfile(user.uid, (profile) => {
        setUserProfile(profile);
      });
      return () => unsubscribe();
    } else {
      setUserProfile(null);
    }
  }, [user]);

  useEffect(() => {
    if (userProfile && userProfile.gruposIds && userProfile.gruposIds.length > 0) {
      api.getUserGrupos(userProfile.uid).then(setMeusGrupos);
    } else {
      setMeusGrupos([]);
    }
  }, [userProfile]);

  useEffect(() => {
    localStorage.setItem("pdl_ai_model", aiModel);
  }, [aiModel]);

  useEffect(() => {
    localStorage.setItem("pdl_custom_api_key", customApiKey);
  }, [customApiKey]);

  useEffect(() => {
    localStorage.setItem("pdl_autosave_interval", autoSaveInterval.toString());
  }, [autoSaveInterval]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setInitializingGroup(true);
        
        // Ensure user profile exists and has email
        const userRef = doc(db, 'users', currentUser.uid);
        await runWithFirestoreRetry(() => setDoc(userRef, {
          uid: currentUser.uid,
          email: currentUser.email?.toLowerCase(),
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
        }, { merge: true }));

        await ensurePDLGroup(currentUser);
        
        const storedId = localStorage.getItem('activeGroupId');
        if (storedId) {
          const group = await api.getGrupos().then(gs => gs.find(g => g.id === storedId));
          if (group) {
            const membership = await api.getMembro(group.id, currentUser.uid);
            if (membership) {
              setActiveGroup(group);
              setActiveGroupId(group.id);
            } else {
              // Also check if user has the group in their profile (migration/fallback)
              const profile = await getDoc(doc(db, 'users', currentUser.uid));
              const ids = profile.exists() ? (profile.data().gruposIds || []) : [];
              if (ids.includes(group.id)) {
                setActiveGroup(group);
                setActiveGroupId(group.id);
              } else {
                localStorage.removeItem('activeGroupId');
                setActiveGroupId(null);
              }
            }
          } else {
            localStorage.removeItem('activeGroupId');
            setActiveGroupId(null);
          }
        }
        setInitializingGroup(false);
        loadData();
      } else {
        setSongs([]);
        setSetlists([]);
        setActiveGroup(null);
        setActiveGroupId(null);
        localStorage.removeItem('activeGroupId');
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [activeGroupId]);

  const ensurePDLGroup = async (u: User) => {
    const all = await api.getGrupos();
    const pdl = all.find(g => g.id === PDL_GROUP_ID);
    if (!pdl) {
      try {
        await api.createGrupo({
          id: PDL_GROUP_ID,
          nome: PDL_GROUP_NAME,
          estilos: ["Pagode", "Samba"],
          descricao: "Grupo original PDL",
          tema: {
            darkPrimaria: "#0F172A",
            darkDestaque: "#EAB308",
            lightPrimaria: "#FFFFFF",
            lightDestaque: "#EAB308"
          }
        });
      } catch (err) {
        console.error("Failed to initialize PDL group:", err);
      }
    } else {
      // Auto-sync existing membership to profile if missing
      try {
        const [membership, profileDoc] = await Promise.all([
          api.getMembro(PDL_GROUP_ID, u.uid),
          getDoc(doc(db, 'users', u.uid))
        ]);
        
        const profileIds = profileDoc.exists() ? (profileDoc.data().gruposIds || []) : [];
        if (membership && !profileIds.includes(PDL_GROUP_ID)) {
          await runWithFirestoreRetry(() => setDoc(doc(db, 'users', u.uid), {
            uid: u.uid,
            gruposIds: arrayUnion(PDL_GROUP_ID)
          }, { merge: true }));
        }
      } catch (err) {
        console.error("Failed to sync PDL membership:", err);
      }
    }
  };

  useEffect(() => {
    if (user && activeGroup) {
      setIsAdminOfCurrentGroup(activeGroup.admins.includes(user.uid));
    } else {
      setIsAdminOfCurrentGroup(false);
    }
  }, [user, activeGroup]);

  useEffect(() => {
    if (user) {
      api.getAdminGrupos(user.uid).then(groups => {
        setAdminGroups(groups);
      });
    } else {
      setAdminGroups([]);
    }
  }, [user]);

  useEffect(() => {
    if (user && adminGroups.length > 0) {
      const unsub = api.subscribeToSolicitacoesPendentes(adminGroups, (solicitudes) => {
        setPendingSolicitacoes(solicitudes);
      });
      return () => unsub();
    } else {
      setPendingSolicitacoes([]);
    }
  }, [user, adminGroups]);

  const appBanner = useMemo(() => {
    if (pendingSolicitacoes.length === 0) return null;
    return (
      <motion.div 
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        className="bg-red-500 text-white z-[700] relative overflow-hidden"
      >
        <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest">
            <UserPlus size={14} className="animate-pulse" />
            <span>Você tem {pendingSolicitacoes.length} solicitação(ões) pendente(s)</span>
          </div>
          <button 
            onClick={() => setIsMemberManagementOpen(true)}
            className="bg-white text-red-500 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-lg hover:bg-slate-100 transition-all shrink-0"
          >
            Ver agora
          </button>
        </div>
      </motion.div>
    );
  }, [pendingSolicitacoes]);

  const handleSelectGroup = (group: Grupo) => {
    setActiveGroup(group);
    setActiveGroupId(group.id);
    localStorage.setItem('activeGroupId', group.id);
  };

  const handleLeaveGroup = () => {
    setActiveGroup(null);
    setActiveGroupId(null);
    localStorage.removeItem('activeGroupId');
  };

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      toast.error("Erro ao fazer login");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      handleLeaveGroup();
    } catch (error) {
      toast.error("Erro ao sair");
    }
  };

  useEffect(() => {
    if (user && activeGroupId) {
      api.getMembro(activeGroupId, user.uid).then(member => {
        if (member) {
          setMemberInfo(member);
          setUserRole(member.papel);
          
          // Check expiration for convidados
          if (member.papel === 'convidado' && member.expiracaoAcesso) {
            const exp = member.expiracaoAcesso.toDate ? member.expiracaoAcesso.toDate() : new Date(member.expiracaoAcesso);
            if (exp < new Date()) {
              setIsAccessExpired(true);
              setActiveGroup(null);
              setActiveGroupId(null);
              localStorage.removeItem('activeGroupId');
              toast.error(`Seu acesso ao grupo "${activeGroup?.nome || 'padrão'}" expirou.`);
              setScreen('home'); // Redirect to group selection
            } else {
              setIsAccessExpired(false);
            }
          } else {
            setIsAccessExpired(false);
          }
        } else {
          setUserRole(null);
          setIsAccessExpired(false);
          setMemberInfo(null);
        }
      });
    } else {
      setUserRole(null);
      setIsAccessExpired(false);
      setMemberInfo(null);
    }
  }, [user, activeGroupId]);

  const loadData = async () => {
    try {
      const [songsData, setlistsData, savedBlocksData] = await Promise.all([
        api.getSongs(activeGroupId || undefined),
        api.getSetlists(activeGroupId || undefined),
        api.getSavedSubBlocks(activeGroupId || undefined)
      ]);
      setSongs(songsData);
      setSetlists(setlistsData);
      setSavedSubBlocks(savedBlocksData);
      
      // Calculate overdue songs
      const now = new Date();
      const overdue = songsData.filter(s => {
        if (!s.dataProximoLembrete) return false;
        const reminderDate = new Date(s.dataProximoLembrete);
        return reminderDate <= now;
      });
      setOverdueSongs(overdue);
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
      toast.error("Erro ao carregar dados");
    }
  };

  useEffect(() => {
    if (songs.length > 0 && currentSetlistId) {
      setBlocks(prevBlocks => {
        let hasChanges = false;
        const newBlocks = prevBlocks.map(block => {
          let blockHasChanges = false;
          const newItems = block.items.map(item => {
            if (item.type === "music" && item.id) {
              const song = songs.find(s => s.id === item.id);
              if (song) {
                if (
                  item.title !== song.title ||
                  item.artist !== song.artist ||
                  item.content !== song.content ||
                  item.content_simplificada !== song.content_simplificada ||
                  item.tom_original !== song.original_key ||
                  item.bpm_original !== song.bpm
                ) {
                  hasChanges = true;
                  blockHasChanges = true;
                  return {
                    ...item,
                    title: song.title,
                    artist: song.artist,
                    content: song.content,
                    content_simplificada: song.content_simplificada,
                    tom_original: song.original_key,
                    bpm_original: song.bpm,
                  };
                }
              }
            }
            return item;
          });
          return blockHasChanges ? { ...block, items: newItems } : block;
        });
        
        return hasChanges ? newBlocks : prevBlocks;
      });
    }
  }, [songs, currentSetlistId]);

  const handleCreateSetlist = (name: string, date: string, location?: string, startTime?: string, endTime?: string, venueName?: string) => {
    let finalName = name;
    if (date) {
      const parts = date.split('-'); // YYYY-MM-DD
      if (parts.length === 3) {
        const ddmm = `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`;
        if (!finalName.includes(ddmm)) {
          finalName = `${finalName} - ${ddmm}`;
        }
      }
    }
    setCurrentSetlistName(finalName);
    setCurrentSetlistDate(date);
    setCurrentSetlistLocation(location || "");
    setCurrentSetlistVenueName(venueName || "");
    setCurrentSetlistStartTime(startTime || "");
    setCurrentSetlistEndTime(endTime || "");
    setCurrentSetlistId(null);
    setSelectedBlockIdx(null);
    setBlocks([{ name: "Bloco 1", items: [] }]);
    setSelectedItem(null);
    setScreen("editor");
  };

  const handleLoadSetlist = (setlist: Setlist) => {
    setCurrentSetlistName(setlist.name);
    setCurrentSetlistDate(setlist.date || "");
    setCurrentSetlistId(setlist.id);
    setCurrentSetlistLocation(setlist.location || "");
    setCurrentSetlistVenueName(setlist.venueName || "");
    setCurrentSetlistStartTime(setlist.startTime || "");
    setCurrentSetlistEndTime(setlist.endTime || "");
    setSelectedBlockIdx(null);
    
    if (setlist.blocks && setlist.blocks.length > 0) {
      // Merge with latest song data from database
      const mergedBlocks = setlist.blocks.map(block => ({
        ...block,
        items: block.items.map(item => {
          if (item.type === "music" && item.id) {
            const song = songs.find(s => s.id === item.id);
            if (song) {
              return {
                ...item, // Keep overrides (tom, bpm, obs, etc.)
                title: song.title,
                artist: song.artist,
                content: song.content,
                content_simplificada: song.content_simplificada,
                tom_original: song.original_key,
                bpm_original: song.bpm,
              };
            }
          }
          return item;
        })
      }));
      setBlocks(mergedBlocks);
    } else {
      // Legacy loading
      const setlistItems: SetlistItem[] = setlist.song_ids.map(id => {
        const song = songs.find(s => s.id === id);
        if (song) {
          return {
            type: "music",
            id: song.id,
            title: song.title,
            artist: song.artist,
            tom: song.original_key,
            tom_original: song.original_key,
            bpm: song.bpm || "",
            content: song.content,
            content_simplificada: song.content_simplificada,
            use_simplificada: false,
            obs: "",
            introducao: "",
            preparacao: ""
          };
        }
        return null;
      }).filter(Boolean) as SetlistItem[];

      setBlocks([{ name: "Bloco 1", items: setlistItems }]);
    }
    
    setSelectedItem(null);
    setScreen("editor");
  };

  const handleCopySetlist = (setlist: Setlist) => {
    setCurrentSetlistName(`${setlist.name} (Cópia)`);
    setCurrentSetlistDate(""); // Requirements: Don't copy date
    setCurrentSetlistLocation(setlist.location || "");
    setCurrentSetlistVenueName(setlist.venueName || "");
    setCurrentSetlistStartTime(setlist.startTime || "");
    setCurrentSetlistEndTime(setlist.endTime || "");
    setCurrentSetlistId(null); // Force as new
    setSelectedBlockIdx(null);
    
    if (setlist.blocks && setlist.blocks.length > 0) {
      // Merge with latest song data
      const mergedBlocks = setlist.blocks.map(block => ({
        ...block,
        items: block.items.map(item => {
          if (item.type === "music" && item.id) {
            const song = songs.find(s => s.id === item.id);
            if (song) {
              return {
                ...item,
                title: song.title,
                artist: song.artist,
                content: song.content,
                content_simplificada: song.content_simplificada,
                tom_original: song.original_key,
                bpm_original: song.bpm,
              };
            }
          }
          return item;
        })
      }));
      setBlocks(mergedBlocks);
    } else {
      const setlistItems = (setlist.song_ids || []).map(id => {
        const song = songs.find(s => s.id === id);
        if (song) {
          return {
            type: "music" as const,
            id: song.id,
            title: song.title,
            artist: song.artist,
            tom: song.original_key,
            tom_original: song.original_key,
            bpm: song.bpm || "",
            content: song.content,
            content_simplificada: song.content_simplificada,
            use_simplificada: false,
            obs: "",
            introducao: "",
            preparacao: ""
          };
        }
        return null;
      }).filter(Boolean) as SetlistItem[];
      setBlocks([{ name: "Bloco 1", items: setlistItems }]);
    }
    
    setSelectedItem(null);
    setScreen("editor");
  };

  const handleDeleteSetlist = async (id: string) => {
    try {
      await api.deleteSetlist(id, activeGroupId || undefined);
      toast.success("Setlist excluída!");
      loadData();
    } catch (error) {
      toast.error("Erro ao excluir setlist");
    }
  };

  const handleSaveProfile = async (displayName: string, photoURL: string) => {
    if (!user || (!displayName && !photoURL)) return;
    try {
      await runWithFirestoreRetry(() => setDoc(doc(db, 'users', user.uid), {
        customDisplayName: displayName,
        customPhotoURL: photoURL
      }, { merge: true }));
      setUserProfile(prev => prev ? { ...prev, customDisplayName: displayName, customPhotoURL: photoURL } : null);
      toast.success("Perfil atualizado!");
      setIsUserProfileModalOpen(false);
    } catch (err) {
      toast.error("Erro ao atualizar perfil");
      throw err;
    }
  };

  const isSavingRef = useRef(false);
  const lastSavedDataRef = useRef<string>("");

  const saveSetlist = async (silent = false) => {
    if (isSavingRef.current) return;

    try {
      const songIds = blocks.flatMap(b => b.items.filter(i => i.type === "music").map(i => i.id!));
      
      // Strip undefined values which cause Firestore errors
      const cleanBlocks = JSON.parse(JSON.stringify(blocks));

      const setlistData = {
        name: currentSetlistName,
        date: currentSetlistDate,
        location: currentSetlistLocation,
        venueName: currentSetlistVenueName,
        startTime: currentSetlistStartTime,
        endTime: currentSetlistEndTime,
        song_ids: songIds,
        blocks: cleanBlocks
      };

      // Check if data actually changed since last save
      const dataString = JSON.stringify(setlistData);
      if (lastSavedDataRef.current === dataString && currentSetlistId) {
        return;
      }

      isSavingRef.current = true;

      if (currentSetlistId) {
        await api.updateSetlist(currentSetlistId, setlistData, activeGroupId || undefined);
        lastSavedDataRef.current = dataString;
        if (!silent) toast.success("Setlist atualizada com sucesso!");
      } else {
        const result = await api.createSetlist(setlistData, activeGroupId || undefined);
        setCurrentSetlistId(result.id);
        lastSavedDataRef.current = dataString;
        if (!silent) toast.success("Setlist salva com sucesso!");
      }
      
      // Removed loadData() to prevent potential loops and save bandwidth.
      // Other users' changes will still be pulled if we implement a real-time listener or manual refresh.
    } catch (error) {
      console.error("Erro ao salvar setlist:", error);
      if (!silent) toast.error("Erro ao salvar setlist");
    } finally {
      isSavingRef.current = false;
    }
  };

  const saveSetlistRef = useRef(saveSetlist);
  useEffect(() => {
    saveSetlistRef.current = saveSetlist;
  }, [saveSetlist]);

  useEffect(() => {
    if (autoSaveInterval > 0 && screen === "editor" && currentSetlistName) {
      const intervalId = setInterval(() => {
        saveSetlistRef.current(true);
      }, autoSaveInterval * 60 * 1000);
      return () => clearInterval(intervalId);
    }
  }, [autoSaveInterval, screen, currentSetlistName, currentSetlistId]);

  // Debounced auto-save for blocks changes (saves 15 seconds after last edit)
  useEffect(() => {
    if (screen === "editor" && currentSetlistId) {
      const timer = setTimeout(() => {
        saveSetlistRef.current(true);
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, [blocks, screen, currentSetlistId]);

  // Debounced auto-save for header metadata changes
  useEffect(() => {
    if (screen === "editor" && currentSetlistId) {
      const timer = setTimeout(() => {
        saveSetlistRef.current(true);
      }, 8000); // Save faster for metadata changes but still relaxed
      return () => clearTimeout(timer);
    }
  }, [currentSetlistName, currentSetlistDate, currentSetlistLocation, currentSetlistVenueName, currentSetlistStartTime, currentSetlistEndTime, screen, currentSetlistId]);

  return (
    <PermissionContext.Provider value={can}>
      <div className="min-h-screen bg-[#020617] text-zinc-100 font-sans selection:bg-yellow-500/30">
      <Toaster position="top-right" />
      
      <AnimatePresence>
        {appBanner}
      </AnimatePresence>
      
      {/* Background Overlay */}
      <div className="fixed inset-0 z-0 opacity-20 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-b from-slate-500/5 to-transparent" />
        <img 
          src="https://images.unsplash.com/photo-1514525253361-bee8718a74a7?auto=format&fit=crop&q=80&w=2000" 
          className="w-full h-full object-cover grayscale"
          alt="Background"
        />
      </div>

      <div className="relative z-[50] flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <header className="h-16 border-b border-slate-800 bg-slate-900/50 backdrop-blur-md flex items-center justify-between px-4 sm:px-6 shrink-0 relative z-[60]">
          <div className="flex items-center gap-3 sm:gap-4">
            <button 
              onClick={() => {
                console.log("Sidebar toggle clicked");
                setIsSidebarOpen(!isSidebarOpen);
              }}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors lg:hidden shrink-0"
            >
              <Menu size={20} />
            </button>
            <div className="relative">
              <button 
                id="group-header-dropdown-button"
                className="flex items-center gap-2 sm:gap-3 cursor-pointer group shrink-0 focus:outline-none bg-transparent border-none p-1 rounded-xl hover:bg-slate-800/50 transition-colors" 
                onClick={(e) => {
                  e.stopPropagation();
                  console.log("Group dropdown button clicked! Current state:", isGroupPopupOpen);
                  setIsGroupPopupOpen(!isGroupPopupOpen);
                }} 
                title="Opções do Grupo"
              >
                <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 flex items-center justify-center bg-slate-800 border border-slate-700 group-hover:border-yellow-500/50 transition-all pointer-events-none relative">
                  {activeGroup?.logoUrl ? (
                    <img src={activeGroup.logoUrl} className="w-full h-full object-cover" alt="Logo" />
                  ) : (
                    <span className="text-xs font-black text-slate-500">{getInitials(activeGroup?.nome || "")}</span>
                  )}
                  {pendingSolicitacoes.length > 0 && (
                    <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-red-500 rounded-full border border-slate-900 z-10" />
                  )}
                </div>
                <div className="flex flex-col min-w-0 text-left pointer-events-none">
                  <div className="flex items-center gap-1">
                    <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate max-w-[120px] sm:max-w-none">
                      {activeGroup?.nome || 'PDL Setlist Pro'}
                    </h1>
                    {activeGroupId && <ChevronDown size={14} className={cn("text-slate-500 transition-transform", isGroupPopupOpen && "rotate-180")} />}
                  </div>
                  {activeGroupId && (
                    <span className="text-[9px] uppercase font-black tracking-widest text-yellow-500 opacity-50 group-hover:opacity-100 transition-opacity">Trocar Grupo</span>
                  )}
                </div>
              </button>

              <AnimatePresence>
                {isGroupPopupOpen && activeGroupId && (
                  <>
                    {/* Invisible backdrop to catch clicks outside */}
                    <div 
                      className="fixed inset-0 z-[190] cursor-default" 
                      onClick={(e) => {
                        e.stopPropagation();
                        console.log("Dropdown backdrop clicked, closing...");
                        setIsGroupPopupOpen(false);
                      }} 
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute top-full left-0 mt-2 w-72 bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl z-[200] overflow-hidden"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="p-3 border-b border-slate-800 flex items-center justify-between px-5 bg-slate-900/90">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Gestão do Grupo</span>
                        <button 
                          onClick={() => setIsGroupPopupOpen(false)} 
                          className="p-1 hover:bg-slate-800 rounded-lg text-slate-500 transition-colors"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="p-2 space-y-1">
                        <button
                          onClick={() => {
                            console.log("Trocar de Grupo clicked");
                            setIsGroupPopupOpen(false);
                            handleLeaveGroup();
                          }}
                          className="w-full px-4 py-4 text-left hover:bg-slate-800/80 rounded-2xl flex items-center gap-4 transition-all group"
                        >
                          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400 group-hover:text-yellow-500 group-hover:bg-slate-700 shadow-lg transition-all">
                            <RefreshCw size={20} />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-sm font-bold text-slate-100 group-hover:text-white transition-colors">Trocar de Grupo</span>
                            <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Mudar ambiente atual</span>
                          </div>
                        </button>

                        {isAdminOfCurrentGroup && (
                          <>
                            <button
                              onClick={() => {
                                setIsGroupPopupOpen(false);
                                setIsMemberManagementOpen(true);
                              }}
                              className="w-full px-4 py-4 text-left hover:bg-slate-800/80 rounded-2xl flex items-center gap-4 transition-all group"
                            >
                              <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400 group-hover:text-yellow-500 group-hover:bg-slate-700 shadow-lg transition-all relative">
                                <Users size={20} />
                                {pendingSolicitacoes.length > 0 && (
                                  <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full border-2 border-slate-900" />
                                )}
                              </div>
                              <div className="flex flex-col">
                                <span className="text-sm font-bold text-slate-100 group-hover:text-white transition-colors">Gerenciar Membros</span>
                                <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Aprovações e acessos</span>
                              </div>
                            </button>

                            <button
                              onClick={() => {
                                console.log("Editar Grupo clicked");
                                setIsGroupPopupOpen(false);
                                setIsEditGroupModalOpen(true);
                              }}
                              className="w-full px-4 py-4 text-left hover:bg-slate-800/80 rounded-2xl flex items-center gap-4 transition-all group"
                            >
                              <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400 group-hover:text-yellow-500 group-hover:bg-slate-700 shadow-lg transition-all">
                                <Settings size={20} />
                              </div>
                              <div className="flex flex-col">
                                <span className="text-sm font-bold text-slate-100 group-hover:text-white transition-colors">Editar Grupo</span>
                                <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Configurações de Administrador</span>
                              </div>
                            </button>
                          </>
                        )}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {screen === "editor" && (
              <button 
                onClick={() => saveSetlist(false)}
                className="flex items-center gap-2 px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-lg font-medium transition-all shadow-lg shadow-yellow-500/20"
              >
                <Save size={18} />
                <span className="hidden sm:inline">Salvar Setlist</span>
              </button>
            )}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setIsUserMenuOpen(true)}
                  className="flex items-center gap-2 p-1 pr-3 hover:bg-slate-800 rounded-full transition-colors border border-transparent hover:border-slate-700"
                >
                  <img src={userProfile?.customPhotoURL || user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userProfile?.customDisplayName || user.displayName || 'User')}&background=random`} alt="User" className="w-8 h-8 rounded-full border border-slate-700" />
                  <span className="text-sm font-bold text-slate-200 hidden sm:block truncate max-w-[100px]">
                    {(userProfile?.customDisplayName || user.displayName || 'User').split(' ')[0]}
                  </span>
                </button>

                <AnimatePresence>
                  {isUserMenuOpen && (
                    <>
                      <div 
                        className="fixed inset-0 z-40"
                        onClick={() => setIsUserMenuOpen(false)}
                      />
                      <motion.div 
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 top-full mt-2 w-64 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl z-50 p-2"
                      >
                        <div className="flex flex-col p-4 border-b border-slate-800">
                          <span className="font-bold text-slate-100">{userProfile?.customDisplayName || user.displayName}</span>
                          <span className="text-xs text-slate-500 truncate">{user.email}</span>
                        </div>
                        <div className="p-2 flex flex-col gap-1">
                          <button
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              setEditingProfileInfo({
                                displayName: userProfile?.customDisplayName || user.displayName || "",
                                photoURL: userProfile?.customPhotoURL || user.photoURL || "",
                              });
                              setIsUserProfileModalOpen(true);
                            }}
                            className="w-full px-4 py-3 text-left hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors text-sm font-medium text-slate-300 hover:text-white"
                          >
                            <UserIcon size={18} className="text-yellow-500" /> Editar Perfil
                          </button>
                          <button 
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              handleLogout();
                            }}
                            className="w-full px-4 py-3 text-left hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors text-sm font-medium text-red-400 hover:text-red-300"
                          >
                            <LogOut size={18} /> Sair
                          </button>
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <button 
                onClick={handleLogin}
                className="px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-lg font-medium transition-all"
              >
                Login com Google
              </button>
            )}
            <button 
              onClick={() => setScreen("home")}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors"
              title="Home"
            >
              <HomeIcon size={20} />
            </button>
          </div>
        </header>

        {(authLoading || initializingGroup) ? (
          <div className="flex-1 flex items-center justify-center">
            <RefreshCw className="animate-spin text-yellow-500" size={32} />
          </div>
        ) : !user ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Music size={64} className="text-yellow-500 mb-6" />
            <h2 className="text-3xl font-bold mb-4">Bem-vindo ao PDL Setlist Pro</h2>
            <p className="text-slate-200 mb-8 max-w-md">Faça login para criar, salvar e gerenciar suas setlists e cifras na nuvem.</p>
            <button 
              onClick={handleLogin}
              className="px-8 py-4 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all shadow-lg shadow-yellow-500/20 text-lg"
            >
              Entrar com Google
            </button>
          </div>
        ) : isAccessExpired ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-950">
            <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border border-red-500/20">
              <Clock size={40} className="text-red-500" />
            </div>
            <h2 className="text-3xl font-bold mb-4 text-white">Acesso Expirado</h2>
            <p className="text-slate-400 mb-8 max-w-md">O seu período de visualização neste grupo terminou. Entre em contato com o administrador para renovar seu acesso.</p>
            <button 
              onClick={() => {
                const searchParams = new URLSearchParams(window.location.search);
                searchParams.delete('grupoId');
                window.history.pushState({}, '', `${window.location.pathname}?${searchParams.toString()}`);
                setActiveGroupId(null);
                setIsAccessExpired(false);
              }}
              className="px-8 py-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-all"
            >
              Voltar para Seleção de Grupo
            </button>
          </div>
        ) : !activeGroupId ? (
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <GroupSelectionScreen 
          onSelectGroup={handleSelectGroup} 
          onLogout={handleLogout}
          meusGruposProp={meusGrupos}
        />
          </div>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Theme Injection */}
            <style>
              {`
                :root {
                  --primary-bg: ${activeGroup?.tema?.darkPrimaria || '#0F172A'};
                  --accent-color: ${activeGroup?.tema?.darkDestaque || '#EAB308'};
                }
              `}
            </style>
            <AnimatePresence>
              {isEditGroupModalOpen && activeGroup && (
                <GroupModal
                  grupo={activeGroup}
                  onClose={() => setIsEditGroupModalOpen(false)}
                  onSuccess={(updatedGroup) => {
                    setActiveGroup(updatedGroup);
                    setIsEditGroupModalOpen(false);
                    // Update admin groups list if title/logo changed
                    api.getAdminGrupos(user?.uid || "").then(setAdminGroups);
                  }}
                />
              )}

              {isMemberManagementOpen && activeGroup && (
                <MemberManagementModal 
                  grupo={activeGroup}
                  onClose={() => setIsMemberManagementOpen(false)}
                />
              )}

              {isUserProfileModalOpen && user && (
                <UserProfileModal
                  user={user}
                  userProfile={userProfile}
                  onClose={() => setIsUserProfileModalOpen(false)}
                  onSave={handleSaveProfile}
                />
              )}
            </AnimatePresence>

            {/* Backdrop for mobile */}
            <AnimatePresence>
              {isSidebarOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsSidebarOpen(false)}
                  className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 lg:hidden"
                />
              )}
            </AnimatePresence>

            {/* Sidebar */}
          <aside className={cn(
            "fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 border-r border-slate-800 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0",
            isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          )}>
            <div className="p-4 flex flex-col h-full">
              <div className="flex items-center justify-between mb-8 lg:hidden">
                <span className="font-bold">Menu</span>
                <button onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
              </div>

              <nav className="space-y-2 flex-1">
                {(can.setlists.create() || can.setlists.visualize()) && (
                  <NavButton 
                    active={screen === "editor"} 
                    onClick={() => { setScreen("editor"); setIsSidebarOpen(false); }}
                    icon={<FileText size={18} />}
                    label="Editor de Setlist"
                  />
                )}
                <NavButton 
                    active={screen === "agenda"} 
                    onClick={() => { setScreen("agenda"); setIsSidebarOpen(false); }}
                    icon={<CalendarIcon size={18} />}
                    label="Agenda"
                  />
                {can.songs.visualize() && (
                  <NavButton 
                    active={screen === "database"} 
                    onClick={() => { setScreen("database"); setIsSidebarOpen(false); }}
                    icon={<Database size={18} />}
                    label="Banco de Músicas"
                  />
                )}
                {can.subBlocks.visualize() && (
                  <NavButton 
                    active={screen === "block-bank"} 
                    onClick={() => { setScreen("block-bank"); setIsSidebarOpen(false); }}
                    icon={<LayoutGrid size={18} />}
                    label="Banco de Sub-Blocos"
                  />
                )}
                {can.group.manage() && (
                  <NavButton 
                    active={screen === "settings"} 
                    onClick={() => { setScreen("settings"); setIsSidebarOpen(false); }}
                    icon={<Settings size={18} />}
                    label="Configurações"
                  />
                )}
                <div className="pt-4 mt-4 border-t border-slate-800">
                  <NavButton 
                    active={screen === "metronome"} 
                    onClick={() => { setScreen("metronome"); setIsSidebarOpen(false); }}
                    icon={<Timer size={18} />}
                    label="Metrônomo"
                  />
                  <NavButton 
                    active={screen === "tuner"} 
                    onClick={() => { setScreen("tuner"); setIsSidebarOpen(false); }}
                    icon={<Mic size={18} />}
                    label="Afinador"
                  />
                </div>
              </nav>

              <div className="mt-auto pt-4 border-t border-slate-800">
                <div className="p-3 bg-slate-800/50 rounded-xl">
                  <div className="flex justify-between items-start mb-1">
                    <p className="text-xs text-slate-300">Setlist Atual</p>
                    <div className="flex items-center gap-1 text-[10px] text-yellow-500 font-bold bg-yellow-500/10 px-1.5 py-0.5 rounded border border-yellow-500/20">
                      <Clock size={10} />
                      {calculateTotalTime(blocks)}
                    </div>
                  </div>
                  <p className="text-sm font-medium truncate">{currentSetlistName}</p>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 overflow-auto relative">
            <AnimatePresence mode="wait">
              {screen === "home" && (
                <HomeScreen 
                  setlists={setlists} 
                  overdueSongs={overdueSongs}
                  onVerMusicas={() => setScreen("database")}
                  onCreate={handleCreateSetlist} 
                  onLoad={handleLoadSetlist}
                  onDelete={handleDeleteSetlist}
                  onCopy={handleCopySetlist}
                />
              )}
              {screen === "editor" && (
                <EditorScreen 
                  blocks={blocks} 
                  setBlocks={setBlocks}
                  songs={songs}
                  selectedItem={selectedItem}
                  setSelectedItem={setSelectedItem}
                  isFullscreen={isFullscreen}
                  setIsFullscreen={setIsFullscreen}
                  currentSetlistName={currentSetlistName}
                  setCurrentSetlistName={setCurrentSetlistName}
                  currentSetlistDate={currentSetlistDate}
                  setCurrentSetlistDate={setCurrentSetlistDate}
                  currentSetlistLocation={currentSetlistLocation}
                  setCurrentSetlistLocation={setCurrentSetlistLocation}
                  currentSetlistVenueName={currentSetlistVenueName}
                  setCurrentSetlistVenueName={setCurrentSetlistVenueName}
                  currentSetlistStartTime={currentSetlistStartTime}
                  setCurrentSetlistStartTime={setCurrentSetlistStartTime}
                  currentSetlistEndTime={currentSetlistEndTime}
                  setCurrentSetlistEndTime={setCurrentSetlistEndTime}
                  selectedBlockIdx={selectedBlockIdx}
                  setSelectedBlockIdx={setSelectedBlockIdx}
                  uiScale={uiScale}
                  obsScale={obsScale}
                  songRatings={songRatings}
                  onRatingUpdate={refreshSongRatings}
                  currentSetlistId={currentSetlistId}
                  savedSubBlocks={savedSubBlocks}
                  onRefreshBank={loadData}
                  activeGroupId={activeGroupId}
                  isGroupPopupOpen={isGroupPopupOpen}
                  setIsGroupPopupOpen={setIsGroupPopupOpen}
                />
              )}
              {screen === "database" && (
                <DatabaseScreen 
                  songs={songs} 
                  onRefresh={loadData} 
                  aiModel={aiModel} 
                  customApiKey={customApiKey} 
                  onShowHistory={setHistorySong}
                  songRatings={songRatings}
                  activeGroupId={activeGroupId}
                />
              )}
              {screen === "block-bank" && (
                <BlockBankScreen 
                  savedSubBlocks={savedSubBlocks} 
                  songs={songs}
                  onRefresh={loadData}
                  activeGroupId={activeGroupId}
                />
              )}
              {screen === "settings" && (
                <SettingsScreen 
                  currentModel={aiModel} 
                  onSave={(model, key) => { setAiModel(model); setCustomApiKey(key); toast.success("Configurações atualizadas!"); }} 
                  uiScale={uiScale}
                  setUiScale={setUiScale}
                  obsScale={obsScale}
                  setObsScale={setObsScale}
                  customApiKey={customApiKey}
                />
              )}
              {screen === "metronome" && (
                <motion.div 
                  initial={{ opacity: 0 }} 
                  animate={{ opacity: 1 }} 
                  exit={{ opacity: 0 }}
                  className="h-full flex items-center justify-center p-4 bg-[#020617]"
                >
                  <Metronome />
                </motion.div>
              )}
              {screen === "agenda" && (
                <AgendaScreen 
                  setlists={setlists}
                  activeGroupId={activeGroupId || ""}
                  onCreateSetlist={handleCreateSetlist}
                  onLoadSetlist={handleLoadSetlist}
                  isAdmin={isAdminOfCurrentGroup}
                  onRefresh={loadData}
                />
              )}
              {screen === "tuner" && (
                <motion.div 
                  initial={{ opacity: 0 }} 
                  animate={{ opacity: 1 }} 
                  exit={{ opacity: 0 }}
                  className="h-full flex items-center justify-center p-4 bg-[#020617]"
                >
                  <Tuner />
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>
        )}
        
        {historySong && (
          <HistoryChartModal song={historySong} onClose={() => setHistorySong(null)} />
        )}
      </div>
    </div>
    </PermissionContext.Provider>
  );
}

// --- Sub-screens ---

function HomeScreen({ setlists, overdueSongs, onVerMusicas, onCreate, onLoad, onDelete, onCopy }: { 
  setlists: Setlist[], 
  overdueSongs: Song[],
  onVerMusicas: () => void,
  onCreate: (name: string, date: string, location?: string, startTime?: string, endTime?: string, venueName?: string) => void,
  onLoad: (setlist: Setlist) => void,
  onDelete: (id: string) => void,
  onCopy: (setlist: Setlist) => void
}) {
  const can = usePermissions();
  const [newName, setNewName] = useState("Show Samba");
  const [newDate, setNewDate] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newVenueName, setNewVenueName] = useState("");
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [setlistToDelete, setSetlistToDelete] = useState<string | null>(null);
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);

  const homeLocationInputRef = useRef<HTMLInputElement>(null);
  const homeAutocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  useEffect(() => {
    if (homeLocationInputRef.current) {
      homeAutocompleteRef.current = new google.maps.places.Autocomplete(homeLocationInputRef.current, {
        types: ['establishment', 'geocode'],
      });

      homeAutocompleteRef.current.addListener('place_changed', () => {
        const place = homeAutocompleteRef.current?.getPlace();
        if (place) {
          setNewLocation(place.formatted_address || '');
          setNewVenueName(place.name || newVenueName || '');
        }
      });

      return () => {
        if (homeAutocompleteRef.current) {
          google.maps.event.clearInstanceListeners(homeAutocompleteRef.current);
        }
      };
    }
  }, []);

  type SortColumn = 'nome' | 'data' | 'blocos' | 'musicas' | 'tempo';
  type SortDirection = 'asc' | 'desc';
  const [sortColumn, setSortColumn] = useState<SortColumn>('data');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const getSetlistStatus = (dateStr: string) => {
    if (!dateStr) return { label: "Próximo", color: "blue" };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // dateStr is YYYY-MM-DD
    const [year, month, day] = dateStr.split('-').map(Number);
    const target = new Date(year, month - 1, day);
    target.setHours(0, 0, 0, 0);
    
    if (target.getTime() === today.getTime()) return { label: "Hoje", color: "emerald" };
    if (target.getTime() < today.getTime()) return { label: "Encerrado", color: "slate" };
    return { label: "Próximo", color: "blue" };
  };

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection(column === 'data' || column === 'nome' ? 'asc' : 'desc');
    }
  };

  const SortIcon = ({ column }: { column: SortColumn }) => {
    if (sortColumn !== column) return <ChevronDown size={14} className="opacity-0 group-hover:opacity-30" />;
    return sortDirection === 'asc' ? <ChevronUp size={14} className="text-emerald-500" /> : <ChevronDown size={14} className="text-emerald-500" />;
  };

  // Group setlists by name, keep the latest one for each name
  const latestSetlists = useMemo(() => {
    const grouped = new Map<string, Setlist>();
    // Sort by date descending so the first one we encounter is the latest
    const sortedDesc = [...setlists].sort((a, b) => {
      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;
      return dateB - dateA;
    });
    
    for (const sl of sortedDesc) {
      if (!grouped.has(sl.name)) {
        grouped.set(sl.name, sl);
      }
    }
    
    const result = Array.from(grouped.values());

    return result.sort((a, b) => {
      let comparison = 0;
      
      if (sortColumn === 'nome') {
        comparison = a.name.localeCompare(b.name);
      } 
      else if (sortColumn === 'data') {
        const parseDate = (d: string | undefined) => {
          if (!d) return 0;
          const [y, m, day] = d.split('-').map(Number);
          const t = new Date(y, m - 1, day);
          t.setHours(0, 0, 0, 0);
          return t.getTime();
        };
        const dateA = parseDate(a.date);
        const dateB = parseDate(b.date);
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayTime = today.getTime();

        const isAFuture = dateA >= todayTime;
        const isBFuture = dateB >= todayTime;

        if (isAFuture && !isBFuture) {
          comparison = -1; // A (Future) comes before B (Past)
        } else if (!isAFuture && isBFuture) {
          comparison = 1; // B (Future) comes before A (Past)
        } else if (isAFuture && isBFuture) {
          comparison = dateA - dateB; // Nearest future first
        } else {
          comparison = dateB - dateA; // Most recent past first (nearest to today)
        }
      }
      else if (sortColumn === 'blocos') {
        comparison = (a.blocks?.length || 0) - (b.blocks?.length || 0);
      }
      else if (sortColumn === 'musicas') {
        comparison = calculateSongCount(a.blocks) - calculateSongCount(b.blocks);
      }
      else if (sortColumn === 'tempo') {
        const getSeconds = (blocks: Block[] | undefined) => {
          const timeStr = calculateTotalTime(blocks);
          const parts = timeStr.split(':').map(Number);
          return (parts[0] || 0) * 60 + (parts[1] || 0);
        };
        comparison = getSeconds(a.blocks) - getSeconds(b.blocks);
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [setlists, sortColumn, sortDirection]);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-6xl mx-auto p-8"
    >
      <ReminderBanner songs={overdueSongs} onVerMusicas={onVerMusicas} />

      <div className="text-center mb-12">
        <h2 className="text-4xl font-bold mb-4">Bem-vindo ao PDL Setlist</h2>
        <p className="text-slate-200">Crie novas setlists ou gerencie as existentes abaixo.</p>
      </div>

      <div className="grid grid-cols-1 gap-8">
        <div className="bg-slate-900/50 border border-slate-800 p-8 rounded-2xl backdrop-blur-sm">
          <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
            <Plus className="text-yellow-500" /> Novo Show
          </h3>
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-end">
              <div className="flex-[2]">
                <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Nome do Show</label>
                <input 
                  type="text" 
                  value={newName}
                  disabled={!can.setlists.create()}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium h-[50px] disabled:opacity-50"
                  placeholder={can.setlists.create() ? "Ex: Show de Sábado" : "Permissão insuficiente para criar"}
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Data do Show</label>
                <input 
                  type="date" 
                  value={newDate}
                  disabled={!can.setlists.create()}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium text-slate-300 h-[50px] disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-end">
              <div className="flex-1 relative">
                <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Estabelecimento (Opcional)</label>
                <input 
                  type="text" 
                  value={newVenueName}
                  disabled={!can.setlists.create()}
                  onChange={(e) => setNewVenueName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium h-[50px] disabled:opacity-50"
                  placeholder="Ex: Bar do Juarez"
                />
              </div>
              <div className="flex-[2] relative">
                <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Endereço (ou buscar no Maps)</label>
                <div className="relative">
                  <MapPin size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input 
                    ref={homeLocationInputRef}
                    type="text" 
                    value={newLocation}
                    disabled={!can.setlists.create()}
                    onChange={(e) => setNewLocation(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-12 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium h-[50px] disabled:opacity-50"
                    placeholder="Busque o endereço ou nome do local..."
                  />
                </div>
              </div>
              <div className="flex-1 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Início</label>
                  <input 
                    type="time" 
                    value={newStartTime}
                    disabled={!can.setlists.create()}
                    onChange={(e) => setNewStartTime(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium h-[50px] disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1 uppercase font-bold tracking-wider">Fim</label>
                  <input 
                    type="time" 
                    value={newEndTime}
                    disabled={!can.setlists.create()}
                    onChange={(e) => setNewEndTime(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium h-[50px] disabled:opacity-50"
                  />
                </div>
              </div>
              <div className="flex gap-2 w-full md:w-auto">
                <button 
                  onClick={() => can.setlists.create() ? onCreate(newName, newDate, newLocation, newStartTime, newEndTime, newVenueName) : toast.error("Sem permissão")}
                  disabled={!can.setlists.create()}
                  className="flex-1 md:flex-none px-8 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all whitespace-nowrap h-[50px] shadow-lg shadow-yellow-500/20 disabled:opacity-50 disabled:grayscale"
                >
                  Criar Show
                </button>
                {can.setlists.create() && (
                  <button 
                    onClick={() => setIsCopyModalOpen(true)}
                    className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl font-bold transition-all border border-slate-700 h-[50px] flex items-center gap-2 shadow-sm"
                    title="Copiar de existente"
                  >
                    <Copy size={18} />
                    <span className="hidden sm:inline">Copiar</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Setlists Table Section */}
        <div className="bg-slate-900/50 border border-slate-800 p-8 rounded-2xl backdrop-blur-sm flex flex-col">
          <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
            <RefreshCw className="text-emerald-500" /> Gerenciar Shows
          </h3>
          
          <div className="overflow-x-auto rounded-xl border border-slate-800 custom-scrollbar">
            <table className="w-full min-w-[800px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-800/50 text-slate-300 text-xs uppercase tracking-wider text-center">
                  <th className="px-6 py-4 font-bold text-left cursor-pointer hover:bg-slate-800 transition-colors group" onClick={() => handleSort('nome')}>
                    <div className="flex items-center gap-1">Nome <SortIcon column="nome" /></div>
                  </th>
                  <th className="px-6 py-4 font-bold cursor-pointer hover:bg-slate-800 transition-colors group" onClick={() => handleSort('data')}>
                    <div className="flex items-center justify-center gap-1">Data <SortIcon column="data" /></div>
                  </th>
                  <th className="px-6 py-4 font-bold cursor-pointer hover:bg-slate-800 transition-colors group" onClick={() => handleSort('blocos')}>
                    <div className="flex items-center justify-center gap-1">Blocos <SortIcon column="blocos" /></div>
                  </th>
                  <th className="px-6 py-4 font-bold cursor-pointer hover:bg-slate-800 transition-colors group" onClick={() => handleSort('musicas')}>
                    <div className="flex items-center justify-center gap-1">Músicas <SortIcon column="musicas" /></div>
                  </th>
                  <th className="px-6 py-4 font-bold cursor-pointer hover:bg-slate-800 transition-colors group" onClick={() => handleSort('tempo')}>
                    <div className="flex items-center justify-center gap-1">Tempo Total <SortIcon column="tempo" /></div>
                  </th>
                  <th className="px-6 py-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {latestSetlists.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-400 italic">
                      Nenhuma setlist salva.
                    </td>
                  </tr>
                ) : (
                  latestSetlists.map(sl => {
                    const status = getSetlistStatus(sl.date || "");
                    const dateDisplay = sl.date ? (
                      sl.date.split('-').reverse().join('/').slice(0, 8) + sl.date.split('-')[0].slice(2)
                    ).replace(/\/\d\d(\d\d)$/, '/$1') : "--/--/--"; 
                    
                    // Simple DD/MM/YY formatter for sl.date (YYYY-MM-DD)
                    const formattedDate = sl.date ? (() => {
                      const [y, m, d] = sl.date.split('-');
                      return `${d}/${m}/${y.slice(2)}`;
                    })() : "--/--/--";

                    return (
                      <tr key={sl.id} className="hover:bg-slate-800/30 transition-colors group text-center">
                        <td className="px-6 py-4 text-left">
                          <div className="flex flex-col">
                            <button 
                              onClick={() => onLoad(sl)}
                              className="font-bold text-slate-100 hover:text-yellow-400 transition-colors text-left"
                            >
                              {sl.name}
                            </button>
                            <div className="flex items-center gap-2 mt-1">
                              <span className={cn(
                                "text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider",
                                status.color === "blue" ? "bg-blue-500/20 text-blue-400 border border-blue-500/30" :
                                status.color === "emerald" ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" :
                                "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                              )}>
                                {status.label}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-slate-300 text-sm font-mono">
                          {formattedDate}
                        </td>
                      <td className="px-6 py-4 text-slate-300">
                        {sl.blocks?.length || 0}
                      </td>
                      <td className="px-6 py-4 text-slate-300">
                        {calculateSongCount(sl.blocks)}
                      </td>
                      <td className="px-6 py-4 text-yellow-500 font-bold font-mono">
                        {calculateTotalTime(sl.blocks)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          {can.setlists.create() && (
                            <button 
                              onClick={() => onCopy(sl)}
                              className="p-2 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded-lg transition-all"
                              title="Duplicar Setlist"
                            >
                              <Copy size={18} />
                            </button>
                          )}
                          <button 
                            onClick={() => onLoad(sl)}
                            className="p-2 text-slate-400 hover:text-yellow-400 hover:bg-slate-800 rounded-lg transition-all"
                            title={can.setlists.edit() ? "Carregar / Editar" : "Visualizar"}
                          >
                            {can.setlists.edit() ? <Edit2 size={18} /> : <FileText size={18} />}
                          </button>
                          {can.setlists.delete() && (
                            <button 
                              onClick={() => setSetlistToDelete(sl.id || null)}
                              className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-all"
                              title="Excluir"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Copy Selection Modal */}
      {isCopyModalOpen && (
        <div 
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setIsCopyModalOpen(false)}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-2xl overflow-hidden flex flex-col p-6 max-h-[80vh]"
          >
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <Copy className="text-yellow-500" size={20} />
                Selecionar Setlist para Copiar
              </h3>
              <button 
                onClick={() => setIsCopyModalOpen(false)}
                className="p-2 hover:bg-slate-800 rounded-lg text-slate-400"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 custom-scrollbar pr-2 mb-6">
              {latestSetlists.length === 0 ? (
                <p className="text-center py-12 text-slate-500">Nenhuma setlist disponível para cópia.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {latestSetlists.map(sl => (
                    <button
                      key={sl.id}
                      onClick={() => {
                        onCopy(sl);
                        setIsCopyModalOpen(false);
                      }}
                      className="flex items-center justify-between p-4 bg-slate-800 hover:bg-slate-700 hover:border-yellow-500/50 border border-slate-700 rounded-xl transition-all group text-left"
                    >
                      <div>
                        <p className="font-bold text-slate-100 group-hover:text-yellow-400 transition-colors">{sl.name}</p>
                        <p className="text-xs text-slate-400 font-mono mt-1">
                          {sl.date ? sl.date.split('-').reverse().join('/') : "Sem data"} • {calculateSongCount(sl.blocks)} músicas
                        </p>
                      </div>
                      <ChevronRight size={18} className="text-slate-500 group-hover:text-yellow-500 group-hover:translate-x-1 transition-all" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button 
              onClick={() => setIsCopyModalOpen(false)}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold transition-all text-slate-300"
            >
              Cancelar
            </button>
          </motion.div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {setlistToDelete && (
        <div 
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setSetlistToDelete(null)}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl overflow-hidden flex flex-col p-6"
          >
            <h3 className="text-xl font-bold mb-4 text-white">Excluir Setlist</h3>
            <p className="text-slate-200 mb-6">
              Tem certeza que deseja excluir esta setlist? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-4">
              <button 
                onClick={() => setSetlistToDelete(null)}
                className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold transition-all"
              >
                Cancelar
              </button>
              <button 
                onClick={() => {
                  if (setlistToDelete) onDelete(setlistToDelete);
                  setSetlistToDelete(null);
                }}
                className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl font-bold transition-all"
              >
                Excluir
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}

function BlockRatingModal({ 
  title, 
  onClose, 
  onSave, 
  initialData, 
  saving 
}: { 
  title: string, 
  onClose: () => void, 
  onSave: (data: Partial<BlockEvaluation>) => void, 
  initialData?: BlockEvaluation | null,
  saving?: boolean
}) {
  const [data, setData] = useState<Partial<BlockEvaluation>>(initialData || {
    execucao: 0,
    energia: 0,
    entrosamento: 0,
    comentario: ""
  });

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl overflow-hidden flex flex-col p-8 space-y-6"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-bold flex items-center gap-2 text-yellow-500">
            <Star size={24} fill="currentColor" /> {title}
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors"><X size={24} /></button>
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Execução</label>
            <StarRating value={data.execucao || 0} onChange={(v) => setData(p => ({ ...p, execucao: v }))} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Energia</label>
            <StarRating value={data.energia || 0} onChange={(v) => setData(p => ({ ...p, energia: v }))} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Entrosamento</label>
            <StarRating value={data.entrosamento || 0} onChange={(v) => setData(p => ({ ...p, entrosamento: v }))} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Comentário</label>
            <textarea 
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500 min-h-[120px] resize-none"
              placeholder="Descreva como foi..."
              value={data.comentario || ""}
              onChange={(e) => setData(p => ({ ...p, comentario: e.target.value }))}
            />
          </div>
        </div>

        <div className="flex gap-4 pt-4">
          <button onClick={onClose} className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all">Cancelar</button>
          <button 
            onClick={() => onSave(data)}
            disabled={saving}
            className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-400 disabled:bg-slate-700 text-slate-950 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/20"
          >
            {saving ? <RefreshCw className="animate-spin" size={20} /> : <Save size={20} />}
            Salvar Avaliação
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function ShowSummaryModal({ blocks, getBlockMedia, getSubBlockMedia, getShowMedia, onClose, showStats, isPastShow }: any) {
  const can = usePermissions();
  const currentMedia = getShowMedia();
  const expectedMedia = showStats.expectedAvg;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-3xl overflow-hidden flex flex-col p-8 space-y-6 max-h-[90vh]"
      >
        <div className="flex items-center justify-between">
           <h3 className="text-2xl font-bold text-yellow-500 flex items-center gap-2">
             <Trophy size={28} /> {isPastShow ? "Resultado do Show" : "Resumo da Previsão"}
           </h3>
           <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors"><X size={24} /></button>
        </div>

        <div className="bg-slate-800/50 p-6 rounded-2xl flex flex-col items-center">
            <p className="text-xs uppercase font-black tracking-widest text-slate-400 mb-2">
              {isPastShow ? "Média Real do Show" : "Nota Esperada do Show"}
            </p>
            <div className="scale-125">
              <StarRating value={isPastShow ? currentMedia : expectedMedia} readonly />
            </div>
            <p className="text-4xl font-black text-white mt-4">
              {(isPastShow ? currentMedia : expectedMedia).toFixed(1)}
            </p>

            {isPastShow && (
              <div className="mt-4 flex flex-col items-center gap-2 border-t border-slate-700 pt-4 w-full">
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Comparação com a Previsão</p>
                <div className="flex items-center gap-6">
                   <div className="text-center">
                     <p className="text-[10px] text-slate-500 uppercase">Esperado</p>
                     <p className="text-xl font-bold text-blue-400">{expectedMedia.toFixed(1)}</p>
                   </div>
                   <ArrowRight size={20} className="text-slate-600" />
                   <div className="text-center">
                     <p className="text-[10px] text-slate-500 uppercase">Real</p>
                     <p className="text-xl font-bold text-yellow-500">{currentMedia.toFixed(1)}</p>
                   </div>
                </div>
                {(() => {
                   const diff = currentMedia - expectedMedia;
                   if (diff > 0.3) return <div className="mt-2 text-xs font-bold text-green-500 uppercase flex items-center gap-2 animate-bounce"><Sparkles size={14} /> Performance excepcional! Excedeu todas as expectativas</div>;
                   if (diff < -0.3) return <div className="mt-2 text-xs font-bold text-yellow-500 uppercase flex items-center gap-2"><AlertCircle size={14} /> Performance abaixo do esperado</div>;
                   return <div className="mt-2 text-xs font-bold text-slate-300 uppercase">Manteve a consistência esperada</div>;
                })()}
              </div>
            )}
        </div>

        <div className="flex-1 overflow-auto custom-scrollbar space-y-6 pr-2">
            {blocks.map((block: any, bIdx: number) => (
                <div key={bIdx} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="font-bold text-slate-200">{block.name}</span>
                        <div className="scale-75 origin-right">
                            <StarRating value={getBlockMedia(bIdx)} readonly />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-4">
                        {getSubBlocks(block.items).map((bq: any, sbIdx: number) => (
                            <div key={sbIdx} className="flex items-center justify-between bg-slate-800/30 p-3 rounded-xl border border-slate-800/50">
                                <span className="text-xs text-slate-400">Sub-Bloco {bIdx+1}.{sbIdx+1}</span>
                                <div className="scale-[0.6] origin-right">
                                    <StarRating value={getSubBlockMedia(bIdx, sbIdx)} readonly />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
      </motion.div>
    </div>
  );
}

export function EditorScreen({ 
  blocks, 
  setBlocks, 
  songs, 
  selectedItem, 
  setSelectedItem, 
  isFullscreen, 
  setIsFullscreen, 
  currentSetlistName, 
  setCurrentSetlistName, 
  currentSetlistDate, 
  setCurrentSetlistDate, 
  currentSetlistLocation,
  setCurrentSetlistLocation,
  currentSetlistVenueName,
  setCurrentSetlistVenueName,
  currentSetlistStartTime,
  setCurrentSetlistStartTime,
  currentSetlistEndTime,
  setCurrentSetlistEndTime,
  selectedBlockIdx,
  setSelectedBlockIdx,
  uiScale, 
  obsScale,
  songRatings,
  onRatingUpdate,
  currentSetlistId,
  savedSubBlocks,
  onRefreshBank,
  activeGroupId,
  isGroupPopupOpen,
  setIsGroupPopupOpen
}: {
  blocks: Block[],
  setBlocks: React.Dispatch<React.SetStateAction<Block[]>>,
  songs: Song[],
  selectedItem: { blockIdx: number; itemIdx: number } | null,
  setSelectedItem: React.Dispatch<React.SetStateAction<{ blockIdx: number; itemIdx: number } | null>>,
  isFullscreen: boolean,
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>,
  currentSetlistName: string,
  setCurrentSetlistName: React.Dispatch<React.SetStateAction<string>>,
  currentSetlistDate: string,
  setCurrentSetlistDate: React.Dispatch<React.SetStateAction<string>>,
  currentSetlistLocation: string,
  setCurrentSetlistLocation: React.Dispatch<React.SetStateAction<string>>,
  currentSetlistVenueName: string,
  setCurrentSetlistVenueName: React.Dispatch<React.SetStateAction<string>>,
  currentSetlistStartTime: string,
  setCurrentSetlistStartTime: React.Dispatch<React.SetStateAction<string>>,
  currentSetlistEndTime: string,
  setCurrentSetlistEndTime: React.Dispatch<React.SetStateAction<string>>,
  selectedBlockIdx: number | null,
  setSelectedBlockIdx: React.Dispatch<React.SetStateAction<number | null>>,
  uiScale: number,
  obsScale: number,
  songRatings: Record<string, SongRatings>,
  onRatingUpdate: (songId: string) => void,
  currentSetlistId: string | null,
  savedSubBlocks: SavedSubBlock[],
  onRefreshBank: () => void,
  activeGroupId: string | null,
  isGroupPopupOpen: boolean,
  setIsGroupPopupOpen: (open: boolean) => void
}) {
  const can = usePermissions();
  const [isSongPickerOpen, setIsSongPickerOpen] = useState(false);
  const [isSubBlockPickerOpen, setIsSubBlockPickerOpen] = useState(false);
  const [isSaveSubBlockAsModalOpen, setIsSaveSubBlockAsModalOpen] = useState<{ blockIdx: number; subBlockIdx: number } | null>(null);
  const [activeTab, setActiveTab] = useState<"editor" | "preview">("editor");
  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [showChords, setShowChords] = useState(true);
  const [selectedSubBlock, setSelectedSubBlock] = useState<{ blockIdx: number, subBlockIdx: number } | null>(null);

  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [isResizing, setIsResizing] = useState(false);
  const [collapsedBlocks, setCollapsedBlocks] = useState<number[]>([]);
  const [collapsedSubBlocks, setCollapsedSubBlocks] = useState<string[]>([]);

  // Rating States
  const [blockRatings, setBlockRatings] = useState<Record<number, BlockRatings>>({});
  const [subBlockRatings, setSubBlockRatings] = useState<Record<string, BlockRatings>>({});
  const [userBlockEvaluations, setUserBlockEvaluations] = useState<Record<number, BlockEvaluation>>({});
  const [userSubBlockEvaluations, setUserSubBlockEvaluations] = useState<Record<string, BlockEvaluation>>({});
  const [ratingModal, setRatingModal] = useState<{ type: 'block' | 'subblock', bIdx: number, sbIdx?: number } | null>(null);
  const [isSavingRating, setIsSavingRating] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [showOnlyCritical, setShowOnlyCritical] = useState(false);

  // History for Undo/Redo
  const [history, setHistory] = useState<Block[][]>([JSON.parse(JSON.stringify(blocks))]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const isInternalChange = useRef(false);

  const pushToHistory = (newBlocks: Block[]) => {
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(JSON.parse(JSON.stringify(newBlocks)));
    if (newHistory.length > 50) newHistory.shift();
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  // Sync history when blocks change externally (if needed) or via user actions
  // For simplicity, we'll manually call pushToHistory in actions or use a ref to track if it was an undo/redo
  
  const undo = () => {
    if (historyIndex > 0) {
      isInternalChange.current = true;
      const prevBlocks = history[historyIndex - 1];
      setBlocks(JSON.parse(JSON.stringify(prevBlocks)));
      setHistoryIndex(historyIndex - 1);
    }
  };

  const editorLocationInputRef = useRef<HTMLInputElement>(null);
  const editorVenueInputRef = useRef<HTMLInputElement>(null);
  const editorAutocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const editorVenueAutocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  useEffect(() => {
    if (editorLocationInputRef.current && !editorAutocompleteRef.current) {
      editorAutocompleteRef.current = new google.maps.places.Autocomplete(editorLocationInputRef.current, {
        types: ['establishment', 'geocode'],
      });

      editorAutocompleteRef.current.addListener('place_changed', () => {
        const place = editorAutocompleteRef.current?.getPlace();
        if (place) {
          if (place.formatted_address) setCurrentSetlistLocation(place.formatted_address);
          if (place.name) {
            // Only set venue name if it's actually an establishment name and not just a street address
            setCurrentSetlistVenueName(place.name);
          }
        }
      });
    }

    if (editorVenueInputRef.current && !editorVenueAutocompleteRef.current) {
      editorVenueAutocompleteRef.current = new google.maps.places.Autocomplete(editorVenueInputRef.current, {
        types: ['establishment'],
      });

      editorVenueAutocompleteRef.current.addListener('place_changed', () => {
        const place = editorVenueAutocompleteRef.current?.getPlace();
        if (place) {
          if (place.name) setCurrentSetlistVenueName(place.name);
          if (place.formatted_address) setCurrentSetlistLocation(place.formatted_address);
        }
      });
    }

    return () => {
      // Clean up listeners but don't null out refs if they might be reused in immediate re-renders
      // Actually, standard practice is to clean up. Let's make it robust.
    };
  }, []); // Keep stable to avoid focus loss, values are handled by props

  const redo = () => {
    if (historyIndex < history.length - 1) {
      isInternalChange.current = true;
      const nextBlocks = history[historyIndex + 1];
      setBlocks(JSON.parse(JSON.stringify(nextBlocks)));
      setHistoryIndex(historyIndex + 1);
    }
  };

  // Rating Calculations
  const getSubBlockMedia = useCallback((bIdx: number, sbIdx: number) => {
    const key = `${bIdx}_${sbIdx}`;
    const ratings = subBlockRatings[key];
    const subBlocks = getSubBlocks(blocks[bIdx].items);
    const subBlockItems = subBlocks[sbIdx]?.items || [];
    const songsInSubBlock = subBlockItems.filter(i => i.type === "music");
    
    let songsAvg = 0;
    if (songsInSubBlock.length > 0) {
      const sum = songsInSubBlock.reduce((acc, item) => {
        const r = songRatings[item.id!]?.geral || 0;
        return acc + r;
      }, 0);
      songsAvg = sum / songsInSubBlock.length;
    }
    
    if (!ratings) return songsAvg;
    const individualAvg = ratings.geral;
    return songsAvg > 0 ? (individualAvg + songsAvg) / 2 : individualAvg;
  }, [subBlockRatings, blocks, songRatings]);

  const getBlockMedia = useCallback((bIdx: number) => {
    const ratings = blockRatings[bIdx];
    const subBlocks = getSubBlocks(blocks[bIdx].items || []);
    let subBlocksSum = 0;
    let subBlocksCount = 0;
    
    for (let i = 0; i < subBlocks.length; i++) {
        const m = getSubBlockMedia(bIdx, i);
        if (m > 0) {
            subBlocksSum += m;
            subBlocksCount++;
        }
    }
    
    const subBlocksAvg = subBlocksCount > 0 ? subBlocksSum / subBlocksCount : 0;
    if (!ratings) return subBlocksAvg;
    
    const individualAvg = ratings.geral;
    return subBlocksAvg > 0 ? (individualAvg + subBlocksAvg) / 2 : individualAvg;
  }, [blockRatings, blocks, getSubBlockMedia]);

  const getShowMedia = useCallback(() => {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < blocks.length; i++) {
        const m = getBlockMedia(i);
        if (m > 0) {
            sum += m;
            count++;
        }
    }
    return count > 0 ? sum / count : 0;
  }, [blocks, getBlockMedia]);

  // Loading ratings
  const loadBlockRatings = useCallback(async () => {
    if (!currentSetlistId) return;
    
    const bRatings: Record<number, BlockRatings> = {};
    const sbRatings: Record<string, BlockRatings> = {};
    const uBEvals: Record<number, BlockEvaluation> = {};
    const uSBEvals: Record<string, BlockEvaluation> = {};

    const promises: Promise<any>[] = [];

    blocks.forEach((block, bIdx) => {
      promises.push(api.getBlockRatings(currentSetlistId, bIdx.toString()).then(r => { bRatings[bIdx] = r; }));
      promises.push(api.getBlockUserEvaluation(currentSetlistId, bIdx.toString()).then(e => { if (e) uBEvals[bIdx] = e; }));
      
      const subBlocks = getSubBlocks(block.items);
      subBlocks.forEach((_, sbIdx) => {
        const key = `${bIdx}_${sbIdx}`;
        promises.push(api.getSubBlockRatings(currentSetlistId, bIdx.toString(), sbIdx.toString()).then(r => { sbRatings[key] = r; }));
        promises.push(api.getSubBlockUserEvaluation(currentSetlistId, bIdx.toString(), sbIdx.toString()).then(e => { if (e) uSBEvals[key] = e; }));
      });
    });

    await Promise.all(promises);
    setBlockRatings(bRatings);
    setSubBlockRatings(sbRatings);
    setUserBlockEvaluations(uBEvals);
    setUserSubBlockEvaluations(uSBEvals);
  }, [currentSetlistId, blocks]);

  useEffect(() => {
    loadBlockRatings();
  }, [currentSetlistId]);

  const sidebarContainerRef = useRef<HTMLDivElement>(null);
  const prevItemsCount = useRef(blocks.reduce((acc, b) => acc + b.items.length, 0));

  useEffect(() => {
    const currentCount = blocks.reduce((acc, b) => acc + b.items.length, 0);
    if (currentCount > prevItemsCount.current && sidebarContainerRef.current) {
      setTimeout(() => {
        if (sidebarContainerRef.current) {
          sidebarContainerRef.current.scrollTo({
            top: sidebarContainerRef.current.scrollHeight,
            behavior: 'smooth'
          });
        }
      }, 100);
    }
    prevItemsCount.current = currentCount;
  }, [blocks]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsResizing(true);
  };

  useEffect(() => {
    const handleMove = (clientX: number) => {
      if (!isResizing) return;
      
      if (clientX < 40) {
        setShowSidebar(false);
      } else {
        if (!showSidebar) setShowSidebar(true);
        const newWidth = Math.min(Math.max(clientX, 150), 600);
        setSidebarWidth(newWidth);
      }
    };

    const handleMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const handleTouchMove = (e: TouchEvent) => handleMove(e.touches[0].clientX);

    const handleEnd = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleEnd);
      window.addEventListener('touchmove', handleTouchMove);
      window.addEventListener('touchend', handleEnd);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [isResizing, showSidebar]);

  const updateBlocks = (newBlocks: Block[]) => {
    setBlocks(newBlocks);
    pushToHistory(newBlocks);
  };

  const toggleBlockCollapse = (bIdx: number) => {
    setCollapsedBlocks(prev => 
      prev.includes(bIdx) ? prev.filter(i => i !== bIdx) : [...prev, bIdx]
    );
  };

  const toggleSubBlockCollapse = (bIdx: number, bqIdx: number) => {
    const key = `${bIdx}-${bqIdx}`;
    setCollapsedSubBlocks(prev => 
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const moveSubBlock = (bIdx: number, bqIdx: number, direction: 'up' | 'down') => {
    const subBlocks = getSubBlocks(blocks[bIdx].items);
    if (direction === 'up' && bqIdx === 0) return;
    if (direction === 'down' && bqIdx === subBlocks.length - 1) return;

    const items = blocks[bIdx].items;
    
    // Chunk logic: from the first item of a sub-block to the item just before the next sub-block
    const chunkStart = (idx: number) => subBlocks[idx].firstItemIdx;
    const chunkEnd = (idx: number) => idx < subBlocks.length - 1 ? subBlocks[idx+1].firstItemIdx : items.length;
    
    let newItems: SetlistItem[];
    if (direction === 'up') {
      const prevStart = chunkStart(bqIdx - 1);
      const prevEnd = chunkEnd(bqIdx - 1);
      const currStart = chunkStart(bqIdx);
      const currEnd = chunkEnd(bqIdx);
      
      const prevChunk = items.slice(prevStart, prevEnd);
      const currChunk = items.slice(currStart, currEnd);
      
      newItems = [
        ...items.slice(0, prevStart),
        ...currChunk,
        ...prevChunk,
        ...items.slice(currEnd)
      ];
    } else {
      const currStart = chunkStart(bqIdx);
      const currEnd = chunkEnd(bqIdx);
      const nextStart = chunkStart(bqIdx + 1);
      const nextEnd = chunkEnd(bqIdx + 1);
      
      const currChunk = items.slice(currStart, currEnd);
      const nextChunk = items.slice(nextStart, nextEnd);
      
      newItems = [
        ...items.slice(0, currStart),
        ...nextChunk,
        ...currChunk,
        ...items.slice(nextEnd)
      ];
    }
    
    const newBlocks = [...blocks];
    newBlocks[bIdx].items = newItems;
    updateBlocks(newBlocks);

    // Swap collapsed states
    setCollapsedSubBlocks(prev => {
      const newPrev = [...prev];
      const me = `${bIdx}-${bqIdx}`;
      const otherIdx = direction === 'up' ? bqIdx - 1 : bqIdx + 1;
      const other = `${bIdx}-${otherIdx}`;

      const meCollapsed = newPrev.includes(me);
      const otherCollapsed = newPrev.includes(other);

      let finalArr = newPrev.filter(k => k !== me && k !== other);
      if (meCollapsed) finalArr.push(other);
      if (otherCollapsed) finalArr.push(me);
      return finalArr;
    });
  };

  const moveBlock = (bIdx: number, direction: 'up' | 'down') => {
    if (direction === 'up' && bIdx > 0) {
      const newBlocks = [...blocks];
      const temp = newBlocks[bIdx];
      newBlocks[bIdx] = newBlocks[bIdx - 1];
      newBlocks[bIdx - 1] = temp;
      updateBlocks(newBlocks);
      
      // Update collapsed state
      setCollapsedBlocks(prev => {
        const newCollapsed = [...prev];
        const isCurrentCollapsed = newCollapsed.includes(bIdx);
        const isPrevCollapsed = newCollapsed.includes(bIdx - 1);
        
        if (isCurrentCollapsed && !isPrevCollapsed) {
          return newCollapsed.filter(i => i !== bIdx).concat(bIdx - 1);
        } else if (!isCurrentCollapsed && isPrevCollapsed) {
          return newCollapsed.filter(i => i !== bIdx - 1).concat(bIdx);
        }
        return newCollapsed;
      });
    } else if (direction === 'down' && bIdx < blocks.length - 1) {
      const newBlocks = [...blocks];
      const temp = newBlocks[bIdx];
      newBlocks[bIdx] = newBlocks[bIdx + 1];
      newBlocks[bIdx + 1] = temp;
      updateBlocks(newBlocks);
      
      // Update collapsed state
      setCollapsedBlocks(prev => {
        const newCollapsed = [...prev];
        const isCurrentCollapsed = newCollapsed.includes(bIdx);
        const isNextCollapsed = newCollapsed.includes(bIdx + 1);
        
        if (isCurrentCollapsed && !isNextCollapsed) {
          return newCollapsed.filter(i => i !== bIdx).concat(bIdx + 1);
        } else if (!isCurrentCollapsed && isNextCollapsed) {
          return newCollapsed.filter(i => i !== bIdx + 1).concat(bIdx);
        }
        return newCollapsed;
      });
    }
  };

  const isPastShow = useMemo(() => {
    if (!currentSetlistDate) return false;
    const { label } = getSetlistBadge(currentSetlistDate);
    return label === "Encerrado";
  }, [currentSetlistDate]);

  const isFutureShow = useMemo(() => {
    if (!currentSetlistDate) return false;
    const { label } = getSetlistBadge(currentSetlistDate);
    return label === "Agendado" || label === "Hoje";
  }, [currentSetlistDate]);

  const calculateExpectedRating = useCallback((songId: string) => {
    const ratings = songRatings[songId];
    if (!ratings || ratings.totalVotos === 0) return null;
    
    const song = songs.find(s => s.id === songId);
    const median = song?.medianaHistorica || ratings.geral;
    
    if (ratings.lastShowRating !== undefined && ratings.lastShowRating > 0) {
      return (median * 0.6) + (ratings.lastShowRating * 0.4);
    }
    
    return median;
  }, [songRatings, songs]);

  const showStats = useMemo(() => {
    const musicItems = blocks.flatMap(b => b.items.filter(i => i.type === 'music' && i.id));
    let expectedSum = 0;
    let expectedCount = 0;
    let ready = 0;
    let needsRehearsal = 0;
    let notRecommended = 0;
    let unrated = 0;
    const criticalIds: string[] = [];

    musicItems.forEach(item => {
      const exp = calculateExpectedRating(item.id!);
      if (exp === null) {
        unrated++;
      } else {
        expectedSum += exp;
        expectedCount++;
        if (exp > 4.0) ready++;
        if (exp < 3.0) {
          needsRehearsal++;
          criticalIds.push(item.id!);
          if (exp < 2.0) notRecommended++;
        }
      }
    });

    return {
      expectedAvg: expectedCount > 0 ? expectedSum / expectedCount : 0,
      ready,
      needsRehearsal,
      notRecommended,
      unrated,
      criticalIds
    };
  }, [blocks, calculateExpectedRating]);

  const handleSaveBlockRating = async (data: Partial<BlockEvaluation>) => {
    if (!currentSetlistId || !ratingModal) return;
    setIsSavingRating(true);
    try {
      if (ratingModal.type === 'block') {
        await api.saveBlockEvaluation(currentSetlistId, ratingModal.bIdx.toString(), data);
      } else {
        await api.saveSubBlockEvaluation(currentSetlistId, ratingModal.bIdx.toString(), ratingModal.sbIdx!.toString(), data);
      }
      toast.success("Avaliação salva com sucesso!");
      loadBlockRatings();
      setRatingModal(null);
    } catch (error) {
      toast.error("Erro ao salvar avaliação.");
    } finally {
      setIsSavingRating(false);
    }
  };

  const handleSelectSubBlockFromBank = (savedSubBlock: SavedSubBlock) => {
    if (selectedItem === null && selectedBlockIdx === null) return;

    const items: SetlistItem[] = savedSubBlock.musicas.map(m => ({
      type: "music",
      id: m.musicaId,
      title: m.titulo,
      artist: m.artista,
      tom: m.tom,
      bpm: m.bpm.toString(),
      duration: m.duracao,
      tempId: Math.random().toString(36).substr(2, 9)
    }));

    // Add metadata to the first item
    if (items.length > 0) {
      items[0].subBlockSavedId = savedSubBlock.id;
      items[0].snapshotMusicas = JSON.parse(JSON.stringify(savedSubBlock.musicas));
    }

    const newBlocks = [...blocks];
    const itemsToInsert: SetlistItem[] = [...items, { type: "pause", label: "Pausa", tempId: Math.random().toString(36).substr(2, 9) }];
    
    if (selectedItem !== null) {
      const { blockIdx, itemIdx } = selectedItem;
      newBlocks[blockIdx].items.splice(itemIdx + 1, 0, ...itemsToInsert);
      updateBlocks(newBlocks);
      setSelectedItem({ blockIdx, itemIdx: itemIdx + itemsToInsert.length });
    } else if (selectedSubBlock !== null) {
      const { blockIdx, subBlockIdx } = selectedSubBlock;
      const subBlocks = getSubBlocks(newBlocks[blockIdx].items);
      const bq = subBlocks[subBlockIdx];
      const insertIdx = bq.firstItemIdx + bq.items.length;
      
      newBlocks[blockIdx].items.splice(insertIdx, 0, ...itemsToInsert);
      updateBlocks(newBlocks);
      setSelectedItem({ blockIdx, itemIdx: insertIdx + itemsToInsert.length - 1 });
    } else {
      const targetBlockIdx = selectedBlockIdx !== null ? selectedBlockIdx : blocks.length - 1;
      newBlocks[targetBlockIdx].items.push(...itemsToInsert);
      updateBlocks(newBlocks);
      setSelectedItem({ blockIdx: targetBlockIdx, itemIdx: newBlocks[targetBlockIdx].items.length - 1 });
    }
    
    setIsSubBlockPickerOpen(false);
    toast.success("Sub-Bloco adicionado!");
  };

  const checkSubBlockSync = useCallback((items: SetlistItem[]) => {
    const firstItem = items[0];
    if (!firstItem || !firstItem.subBlockSavedId || !firstItem.snapshotMusicas) return "not-saved";
    
    // Compare current musicas within this sub-block with snapshot
    const currentMusicas = items.filter(i => i.type === "music").map(m => ({
      musicaId: m.id || "",
      titulo: m.title || "",
      artista: m.artist || "",
      tom: m.tom || "",
      bpm: parseInt(m.bpm || "0"),
      duracao: m.duration || "00:00"
    }));

    const snapshotMusicas = firstItem.snapshotMusicas;
    if (currentMusicas.length !== snapshotMusicas.length) return "modified";

    for (let i = 0; i < snapshotMusicas.length; i++) {
        const s = snapshotMusicas[i];
        const c = currentMusicas[i];
        if (s.musicaId !== c.musicaId || s.tom !== c.tom || s.bpm !== c.bpm || s.duracao !== c.duracao) {
            return "modified";
        }
    }

    return "synced";
  }, []);

  const handleUpdateSubBlockFromBank = async (bIdx: number, bqIdx: number) => {
    const subBlocks = getSubBlocks(blocks[bIdx].items);
    const bq = subBlocks[bqIdx];
    const firstItem = bq.items[0];
    if (!firstItem?.subBlockSavedId) return;

  const saved = savedSubBlocks.find(sb => sb.id === firstItem.subBlockSavedId);
    if (!saved) {
      toast.error("Sub-Bloco original não encontrado no banco.");
      return;
    }

    const newItems: SetlistItem[] = saved.musicas.map(m => {
        return {
            type: "music",
            id: m.musicaId,
            title: m.titulo,
            artist: m.artista,
            tom: m.tom,
            bpm: m.bpm.toString(),
            duration: m.duracao,
            tempId: Math.random().toString(36).substr(2, 9)
        };
    });

    // Add metadata to the first item
    if (newItems.length > 0) {
      newItems[0].subBlockSavedId = saved.id;
      newItems[0].snapshotMusicas = JSON.parse(JSON.stringify(saved.musicas));
    }

    const newBlocks = [...blocks];
    newBlocks[bIdx].items.splice(bq.firstItemIdx, bq.items.length, ...newItems);
    updateBlocks(newBlocks);
    toast.success("Sub-Bloco atualizado com a versão do banco.");
  };

  const handleSaveSubBlockToBank = async (bIdx: number, bqIdx: number) => {
      const subBlocks = getSubBlocks(blocks[bIdx].items);
      const bq = subBlocks[bqIdx];
      const firstItem = bq.items[0];
      if (!firstItem?.subBlockSavedId) return;

      const musicas = bq.items.filter(i => i.type === "music").map(m => ({
          musicaId: m.id!,
          titulo: m.title!,
          artista: m.artist!,
          tom: m.tom!,
          bpm: parseInt(m.bpm || "0"),
          duracao: m.duration || "00:00"
      }));

      const totalMusicas = musicas.length;
      let totalSeconds = 0;
      musicas.forEach(m => {
        const [min, sec] = (m.duracao || "00:00").split(':').map(Number);
        totalSeconds += (min * 60) + (sec || 0);
      });
      const m = Math.floor(totalSeconds / 60);
      const s = totalSeconds % 60;
      const duracaoTotal = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;

      try {
          await api.saveSavedSubBlock({
              id: firstItem.subBlockSavedId,
              musicas,
              totalMusicas,
              duracaoTotal,
              nome: firstItem.subBlockSavedId ? savedSubBlocks.find(s => s.id === firstItem.subBlockSavedId)?.nome : ""
          }, activeGroupId || undefined);
          
          const newBlocks = [...blocks];
          const newBqItems = [...bq.items];
          newBqItems[0] = {
              ...newBqItems[0],
              snapshotMusicas: JSON.parse(JSON.stringify(musicas))
          };
          newBlocks[bIdx].items.splice(bq.firstItemIdx, bq.items.length, ...newBqItems);
          updateBlocks(newBlocks);
          onRefreshBank();
          toast.success("Banco de sub-blocos atualizado!");
      } catch (error) {
          toast.error("Erro ao atualizar banco.");
      }
  };

  const handleSaveAsNewSubBlock = async (bIdx: number, bqIdx: number, nome: string) => {
    const subBlocks = getSubBlocks(blocks[bIdx].items);
    const bq = subBlocks[bqIdx];
    
    const musicas = bq.items.filter(i => i.type === "music").map(m => ({
        musicaId: m.id!,
        titulo: m.title!,
        artista: m.artist!,
        tom: m.tom!,
        bpm: parseInt(m.bpm || "0"),
        duracao: m.duration || "00:00"
    }));

    const totalMusicas = musicas.length;
    let totalSeconds = 0;
    musicas.forEach(m => {
      const [min, sec] = (m.duracao || "00:00").split(':').map(Number);
      totalSeconds += (min * 60) + (sec || 0);
    });
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    const duracaoTotal = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;

    try {
        const { id } = await api.saveSavedSubBlock({
            nome,
            musicas,
            totalMusicas,
            duracaoTotal
        }, activeGroupId || undefined);
        
        const newBlocks = [...blocks];
        const newBqItems = [...bq.items];
        newBqItems[0] = {
            ...newBqItems[0],
            subBlockSavedId: id,
            snapshotMusicas: JSON.parse(JSON.stringify(musicas))
        };
        newBlocks[bIdx].items.splice(bq.firstItemIdx, bq.items.length, ...newBqItems);
        updateBlocks(newBlocks);
        onRefreshBank();
        setIsSaveSubBlockAsModalOpen(null);
        toast.success("Novo sub-bloco salvo no banco!");
    } catch (error) {
        toast.error("Erro ao salvar no banco.");
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 100,
        tolerance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    const hasMissingIds = blocks.some(b => b.items.some(i => !i.tempId));
    if (hasMissingIds) {
      const newBlocks = blocks.map(block => ({
        ...block,
        items: block.items.map(item => ({
          ...item,
          tempId: item.tempId || Math.random().toString(36).substr(2, 9)
        }))
      }));
      setBlocks(newBlocks); // Don't push to history for ID generation
    }
  }, [blocks, setBlocks]);

  const handleDragEnd = (event: DragEndEvent, bIdx: number) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const newBlocks = [...blocks];
      const items = newBlocks[bIdx].items;
      const oldIndex = items.findIndex(item => item.tempId === active.id);
      const newIndex = items.findIndex(item => item.tempId === over.id);
      
      newBlocks[bIdx].items = arrayMove(items, oldIndex, newIndex);
      updateBlocks(newBlocks);
      
      if (selectedItem?.blockIdx === bIdx && selectedItem?.itemIdx === oldIndex) {
        setSelectedItem({ blockIdx: bIdx, itemIdx: newIndex });
      }
    }
  };

  const currentItem = selectedItem ? blocks[selectedItem.blockIdx].items[selectedItem.itemIdx] : null;

  const updateItem = (blockIdx: number, itemIdx: number, updates: Partial<SetlistItem>) => {
    const newBlocks = [...blocks];
    newBlocks[blockIdx].items[itemIdx] = { ...newBlocks[blockIdx].items[itemIdx], ...updates };
    updateBlocks(newBlocks);
  };

  const moveItem = (blockIdx: number, itemIdx: number, direction: number) => {
    const newBlocks = [...blocks];
    const items = newBlocks[blockIdx].items;
    const newIdx = itemIdx + direction;
    if (newIdx >= 0 && newIdx < items.length) {
      [items[itemIdx], items[newIdx]] = [items[newIdx], items[itemIdx]];
      updateBlocks(newBlocks);
      if (selectedItem?.blockIdx === blockIdx && selectedItem?.itemIdx === itemIdx) {
        setSelectedItem({ blockIdx, itemIdx: newIdx });
      }
    }
  };

  const deleteItem = (blockIdx: number, itemIdx: number) => {
    const newBlocks = [...blocks];
    newBlocks[blockIdx].items.splice(itemIdx, 1);
    updateBlocks(newBlocks);
    setSelectedItem(null);
  };

  const addBlock = () => {
    updateBlocks([...blocks, { name: `Bloco ${blocks.length + 1}`, items: [] }]);
  };

  const deleteBlock = (idx: number) => {
    if (blocks.length > 1) {
      const newBlocks = [...blocks];
      newBlocks.splice(idx, 1);
      updateBlocks(newBlocks);
      setSelectedItem(null);
      if (selectedBlockIdx === idx) {
        setSelectedBlockIdx(null);
      } else if (selectedBlockIdx !== null && selectedBlockIdx > idx) {
        setSelectedBlockIdx(selectedBlockIdx - 1);
      }
    }
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left Panel: Tree View */}
      <div 
        style={{ width: showSidebar ? sidebarWidth : 0 }}
        className={cn(
          "relative border-r border-slate-800 flex flex-col bg-slate-900/30 shrink-0 transition-all duration-300 ease-in-out overflow-hidden",
          isResizing && "transition-none"
        )}
      >
        <div className="p-4 border-b border-slate-800 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm uppercase tracking-wider text-slate-300">Estrutura</h3>
            <div className="flex items-center gap-1 ml-2">
              <button 
                onClick={undo}
                disabled={historyIndex === 0}
                className="p-1 text-slate-300 hover:text-yellow-400 disabled:opacity-30 disabled:hover:text-slate-300 transition-colors"
                title="Desfazer (Undo)"
              >
                <Undo2 size={16} />
              </button>
              <button 
                onClick={redo}
                disabled={historyIndex === history.length - 1}
                className="p-1 text-slate-300 hover:text-yellow-400 disabled:opacity-30 disabled:hover:text-slate-300 transition-colors"
                title="Refazer (Redo)"
              >
                <Redo2 size={16} />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const isAllCifras = blocks.every(b => b.items.every(i => i.type !== 'music' || i.viewMode !== 'letras'));
                const newMode: 'letras' | 'cifras' = isAllCifras ? 'letras' : 'cifras';
                const newBlocks = blocks.map(b => ({
                  ...b,
                  items: b.items.map(i => i.type === 'music' ? { ...i, viewMode: newMode } : i)
                }));
                updateBlocks(newBlocks);
              }}
              disabled={!can.setlists.edit()}
              className={cn(
                "text-[10px] sm:text-xs font-bold px-3 py-1.5 rounded-full transition-colors truncate max-w-[120px]",
                (()=>{
                  const hasMusic = blocks.some(b => b.items.some(i => i.type === 'music'));
                  const allCifras = blocks.every(b => b.items.every(i => i.type !== 'music' || i.viewMode !== 'letras'));
                  const allLetras = blocks.every(b => b.items.every(i => i.type !== 'music' || i.viewMode === 'letras'));
                  if (!hasMusic || allCifras) return "bg-yellow-500 text-black";
                  if (allLetras) return "bg-slate-800 text-slate-200 hover:bg-slate-700";
                  return "bg-amber-600/80 text-white"; // Mixed state
                })(),
                !can.setlists.edit() && "opacity-50 cursor-not-allowed"
              )}
              title="Alternar entre Cifras e Letras em todas as músicas"
            >
              {(()=>{
                const hasMusic = blocks.some(b => b.items.some(i => i.type === 'music'));
                const allCifras = blocks.every(b => b.items.every(i => i.type !== 'music' || i.viewMode !== 'letras'));
                const allLetras = blocks.every(b => b.items.every(i => i.type !== 'music' || i.viewMode === 'letras'));
                if (!hasMusic || allCifras) return "Cifras";
                if (allLetras) return "Letra";
                return "Cifra/Letra";
              })()}
            </button>
            <button 
              onClick={addBlock}
              disabled={!can.setlists.edit()}
              className="p-1 hover:bg-slate-800 rounded text-yellow-400 disabled:opacity-30"
              title="Adicionar Bloco"
            >
              <Plus size={20} />
            </button>
          </div>
        </div>

        {/* Global Addition Buttons - Always Visible at the top */}
        {can.setlists.edit() && (
          <div className="p-4 border-b border-slate-800 bg-slate-900/30">
            <div className="flex gap-2">
              <button 
                onClick={() => setIsSongPickerOpen(true)}
                className="flex-1 py-3 text-xs bg-slate-800 hover:bg-[#1e293b] rounded-xl border border-slate-700/50 hover:border-yellow-500/30 transition-all flex flex-col items-center justify-center gap-1 group"
              >
                <div className="w-8 h-8 rounded-full bg-yellow-500/10 flex items-center justify-center group-hover:bg-yellow-500/20 transition-colors">
                  <Music2 size={16} className="text-yellow-500" />
                </div>
                <span className="font-bold">+ Música</span>
              </button>
              <button 
                onClick={() => {
                  const newItem: SetlistItem = { 
                    type: "pause", 
                    label: "Pausa",
                    duration: "01:00",
                    tempId: Math.random().toString(36).substr(2, 9)
                  };
                  const newBlocks = [...blocks];
                  if (selectedItem) {
                    const { blockIdx, itemIdx } = selectedItem;
                    newBlocks[blockIdx].items.splice(itemIdx + 1, 0, newItem);
                    updateBlocks(newBlocks);
                    setSelectedItem({ blockIdx, itemIdx: itemIdx + 1 });
                  } else {
                    const targetIdx = selectedBlockIdx !== null ? selectedBlockIdx : blocks.length - 1;
                    newBlocks[targetIdx].items.push(newItem);
                    updateBlocks(newBlocks);
                    setSelectedItem({ blockIdx: targetIdx, itemIdx: newBlocks[targetIdx].items.length - 1 });
                  }
                }}
                className="flex-1 py-3 text-xs bg-slate-800 hover:bg-[#1e293b] rounded-xl border border-slate-700/50 hover:border-yellow-500/30 transition-all flex flex-col items-center justify-center gap-1 group"
              >
                <div className="w-8 h-8 rounded-full bg-slate-700/20 flex items-center justify-center group-hover:bg-slate-700/40 transition-colors">
                  <Timer size={16} className="text-slate-400" />
                </div>
                <span className="font-bold">+ Pausa</span>
              </button>
              <button 
                onClick={() => setIsSubBlockPickerOpen(true)}
                className="flex-1 py-3 text-xs bg-slate-800 hover:bg-[#1e293b] rounded-xl border border-slate-700/50 hover:border-yellow-500/30 transition-all flex flex-col items-center justify-center gap-1 group"
              >
                <div className="w-8 h-8 rounded-full bg-yellow-500/10 flex items-center justify-center group-hover:bg-yellow-500/20 transition-colors">
                  <LayoutGrid size={16} className="text-yellow-500" />
                </div>
                <span className="font-bold text-yellow-500">+ Sub-Bloco</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto p-4 space-y-6 custom-scrollbar">

        {blocks.map((block, bIdx) => {
          const isCollapsed = collapsedBlocks.includes(bIdx);
          return (
          <div key={bIdx} className="space-y-2">
              <div className="flex items-center justify-between group">
                <div className="flex items-center gap-2 flex-1">
                  <button 
                    onClick={() => toggleBlockCollapse(bIdx)}
                    className="p-1 text-slate-300 hover:text-yellow-400 transition-colors"
                    title={isCollapsed ? "Expandir Bloco" : "Retrair Bloco"}
                  >
                    {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                  </button>
                  <input 
                    type="text" 
                    value={block.name}
                    onChange={(e) => {
                      const newBlocks = [...blocks];
                      newBlocks[bIdx].name = e.target.value;
                      updateBlocks(newBlocks);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedBlockIdx(bIdx);
                      setSelectedItem(null);
                      setSelectedSubBlock(null);
                    }}
                    className={cn(
                      "bg-transparent font-bold text-sm focus:outline-none focus:text-yellow-400 transition-colors w-full cursor-pointer",
                      selectedBlockIdx === bIdx && !selectedItem ? "text-yellow-400" : ""
                    )}
                  />
                </div>
                <div className="flex items-center gap-1.5 px-2">
                  <div className="flex items-center gap-1 ml-2">
                    <Star size={10} className="text-yellow-500" fill="currentColor" />
                    <span className="text-[10px] font-bold text-yellow-500/80">{getBlockMedia(bIdx).toFixed(1)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => moveBlock(bIdx, 'up')} 
                    disabled={bIdx === 0}
                    className="p-1 text-slate-300 hover:text-yellow-400 disabled:opacity-30 disabled:hover:text-slate-300"
                    title="Mover para Cima"
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button 
                    onClick={() => moveBlock(bIdx, 'down')} 
                    disabled={bIdx === blocks.length - 1}
                    className="p-1 text-slate-300 hover:text-yellow-400 disabled:opacity-30 disabled:hover:text-slate-300"
                    title="Mover para Baixo"
                  >
                    <ChevronDown size={14} />
                  </button>
                  <button onClick={() => deleteBlock(bIdx)} className="p-1 text-slate-300 hover:text-red-400" title="Excluir Bloco"><Trash2 size={14} /></button>
                </div>
              </div>
              
              {!isCollapsed && (
              <div className="space-y-1 pl-2 border-l border-slate-800">
                <DndContext 
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e) => handleDragEnd(e, bIdx)}
                >
                  <SortableContext 
                    items={block.items.map(i => i.tempId || "")}
                    strategy={verticalListSortingStrategy}
                  >
                    {block.items.map((item, iIdx) => {
                      if (showOnlyCritical && item.type === 'music' && item.id) {
                        const exp = calculateExpectedRating(item.id);
                        if (exp === null || exp >= 3.0) return null;
                      }
                      return (
                      <SortableItem 
                        key={item.tempId || iIdx}
                        id={item.tempId || ""}
                        item={item}
                        bIdx={bIdx}
                        iIdx={iIdx}
                        selectedItem={selectedItem}
                        setSelectedItem={setSelectedItem}
                        moveItem={moveItem}
                        deleteItem={deleteItem}
                        onUpdate={(updates: any) => updateItem(bIdx, iIdx, updates)}
                        blocks={blocks}
                        setSelectedBlockIdx={setSelectedBlockIdx}
                        setSelectedSubBlock={setSelectedSubBlock}
                        selectedSubBlock={selectedSubBlock}
                        songRatings={songRatings}
                        getSubBlockMedia={getSubBlockMedia}
                        calculateExpectedRating={calculateExpectedRating}
                        isFutureShow={isFutureShow}
                        checkSubBlockSync={checkSubBlockSync}
                        handleUpdateSubBlockFromBank={handleUpdateSubBlockFromBank}
                        handleSaveSubBlockToBank={handleSaveSubBlockToBank}
                        setIsSaveSubBlockAsModalOpen={setIsSaveSubBlockAsModalOpen}
                        collapsedSubBlocks={collapsedSubBlocks}
                        toggleSubBlockCollapse={toggleSubBlockCollapse}
                        moveSubBlock={moveSubBlock}
                      />
                    );})}
                  </SortableContext>
                </DndContext>

              {bIdx < blocks.length - 1 && (
                <div className="pt-2 border-t border-slate-800/50">
                  <div className="flex items-center gap-3 px-2 py-1.5 bg-slate-800/30 rounded-lg border border-slate-700/30">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Intervalo entre blocos:</span>
                    <input 
                      type="text" 
                      value={block.interval || ""}
                      onChange={(e) => {
                        const newBlocks = [...blocks];
                        newBlocks[bIdx].interval = e.target.value;
                        updateBlocks(newBlocks);
                      }}
                      className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-[10px] focus:outline-none focus:ring-1 focus:ring-yellow-500 w-16 font-mono text-yellow-500"
                      placeholder="00:00"
                    />
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
        );
      })}
        </div>
      </div>

      {/* Resizable Handle */}
      <div 
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        className={cn(
          "w-2 md:w-1.5 h-full cursor-col-resize hover:bg-yellow-500/50 transition-colors z-50 shrink-0 flex items-center justify-center group",
          isResizing && "bg-yellow-500",
          !showSidebar && "w-6 bg-slate-900/40 hover:bg-slate-800/60 border-r border-slate-700"
        )}
      >
        <div className={cn(
          "w-1 h-8 bg-slate-700 rounded-full group-hover:bg-yellow-500 transition-colors",
          !showSidebar && "h-12 bg-yellow-500/50"
        )} />
        {!showSidebar && (
          <ChevronRight size={14} className="absolute text-yellow-500 animate-pulse" />
        )}
      </div>

      {/* Right Panel: Editor/Preview */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-3 md:p-4 border-b border-slate-800 bg-slate-900/50 flex items-center gap-3 md:gap-4">
          <button 
            onClick={() => setShowSidebar(!showSidebar)}
            className="p-2 hover:bg-slate-800 rounded-lg text-slate-300 transition-colors shrink-0"
            title={showSidebar ? "Esconder Estrutura" : "Mostrar Estrutura"}
          >
            {showSidebar ? <PanelLeftClose size={20} /> : <PanelLeft size={20} />}
          </button>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <input 
              type="text" 
              value={currentSetlistName}
              onChange={(e) => setCurrentSetlistName(e.target.value)}
              className="bg-transparent font-bold text-base md:text-lg focus:outline-none focus:text-yellow-400 transition-colors w-full truncate"
              placeholder="Nome da Setlist"
            />
            <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
              <input 
                type="date" 
                value={currentSetlistDate}
                onChange={(e) => {
                  const newDate = e.target.value;
                  setCurrentSetlistDate(newDate);
                  
                  // Auto update name if date is changed
                  if (newDate) {
                    const parts = newDate.split('-');
                    const ddmm = `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`;
                    
                    const dateRegex = / - \d{2}\/\d{2}\/\d{2}$/;
                    if (dateRegex.test(currentSetlistName)) {
                      setCurrentSetlistName(currentSetlistName.replace(dateRegex, ` - ${ddmm}`));
                    } else {
                      setCurrentSetlistName(`${currentSetlistName} - ${ddmm}`);
                    }
                  }
                }}
                className="bg-slate-800/50 border border-slate-700/50 rounded px-2 py-0.5 text-[10px] font-bold text-slate-400 focus:outline-none focus:ring-1 focus:ring-yellow-500/50 shrink-0"
              />
              <div className="flex items-center gap-2 shrink-0">
                <Store size={12} className="text-zinc-500" />
                <input 
                  ref={editorVenueInputRef}
                  type="text"
                  placeholder="Estabelecimento"
                  value={currentSetlistVenueName}
                  onChange={e => setCurrentSetlistVenueName(e.target.value)}
                  className="bg-slate-800/50 border border-slate-700/50 rounded px-2 py-0.5 text-[10px] font-bold text-slate-400 focus:outline-none focus:ring-1 focus:ring-yellow-500/50 w-32 md:w-48"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <MapPin size={12} className="text-zinc-500" />
                <input 
                  ref={editorLocationInputRef}
                  type="text"
                  placeholder="Endereço"
                  value={currentSetlistLocation}
                  onChange={e => setCurrentSetlistLocation(e.target.value)}
                  className="bg-slate-800/50 border border-slate-700/50 rounded px-2 py-0.5 text-[10px] font-bold text-slate-400 focus:outline-none focus:ring-1 focus:ring-yellow-500/50 w-32 md:w-64"
                />
              </div>
              <div className="flex items-center gap-1 border-l border-slate-800 pl-2 shrink-0">
                <Clock size={12} className="text-zinc-500" />
                <input 
                  type="time"
                  value={currentSetlistStartTime}
                  onChange={e => setCurrentSetlistStartTime(e.target.value)}
                  className="bg-slate-800/50 border border-slate-700/50 rounded px-2 py-0.5 text-[10px] font-bold text-slate-400 focus:outline-none focus:ring-1 focus:ring-yellow-500/50"
                />
                <span className="text-[10px] text-zinc-600">-</span>
                <input 
                  type="time"
                  value={currentSetlistEndTime}
                  onChange={e => setCurrentSetlistEndTime(e.target.value)}
                  className="bg-slate-800/50 border border-slate-700/50 rounded px-2 py-0.5 text-[10px] font-bold text-slate-400 focus:outline-none focus:ring-1 focus:ring-yellow-500/50"
                />
              </div>
            </div>
          </div>
        </div>
        {selectedItem || selectedBlockIdx !== null || activeTab === "preview" ? (
          <div className="flex flex-col h-full">
            {/* Tabs/Toolbar */}
            <div className="h-12 border-b border-slate-800 flex items-center justify-between px-4 bg-slate-900/50">
              <div className="flex gap-4 items-center">
                <button 
                  onClick={() => setActiveTab("editor")}
                  className={cn("text-sm font-bold pb-1", activeTab === "editor" ? "border-b-2 border-yellow-500" : "text-slate-300 hover:text-zinc-300")}
                >
                  Editor
                </button>
                <button 
                  onClick={() => setActiveTab("preview")}
                  className={cn("text-sm font-bold pb-1", activeTab === "preview" ? "border-b-2 border-yellow-500" : "text-slate-300 hover:text-zinc-300")}
                >
                  Preview
                </button>
                <div className="w-px h-4 bg-slate-800 mx-2"></div>
                <button
                  onClick={() => setShowChords(!showChords)}
                  className={cn(
                    "text-xs font-bold px-3 py-1 rounded-full transition-colors",
                    showChords ? "bg-yellow-500 text-black" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                  )}
                >
                  {showChords ? "Cifras" : "Letra"}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => exportToPDF(blocks, currentSetlistName)}
                  className="p-1.5 hover:bg-slate-800 rounded text-slate-200"
                  title="Exportar PDF"
                >
                  <Download size={18} />
                </button>
                <button 
                  onClick={() => setIsFullscreen(true)}
                  className="p-1.5 hover:bg-slate-800 rounded text-slate-200"
                  title="Fullscreen"
                >
                  <Maximize2 size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-0 custom-scrollbar flex flex-col">
              {/* Top Show Summary */}
      {(isPastShow || isFutureShow) && (
        <div className="bg-slate-900/90 backdrop-blur-md border-b border-slate-800 py-3 px-4 sticky top-0 z-20">
          <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div className="flex flex-col items-center md:items-start">
                <p className="text-[10px] uppercase font-black text-slate-500 tracking-widest mb-1">
                  {isPastShow ? "Resultado do Show" : "Previsão do Show"}
                </p>
                <div className="flex items-center gap-3">
                  <div className="scale-90 origin-left">
                    <StarRating value={isPastShow ? getShowMedia() : showStats.expectedAvg} readonly />
                  </div>
                  <span className={cn(
                    "text-2xl font-black",
                    isFutureShow ? "text-blue-400" : "text-yellow-500"
                  )}>
                    {(isPastShow ? getShowMedia() : showStats.expectedAvg).toFixed(1)}
                  </span>
                </div>
                {isPastShow && (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 font-bold">Esperado: {showStats.expectedAvg.toFixed(1)} → Real: {getShowMedia().toFixed(1)}</span>
                    {(() => {
                      const diff = getShowMedia() - showStats.expectedAvg;
                      if (diff > 0.3) return <span className="text-[10px] font-bold text-green-500 uppercase tracking-tighter">Melhor que o esperado!</span>;
                      if (diff < -0.3) return <span className="text-[10px] font-bold text-yellow-500 uppercase tracking-tighter">Abaixo do esperado</span>;
                      return <span className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Dentro do esperado</span>;
                    })()}
                  </div>
                )}
              </div>

              {isFutureShow && (
                <div className="hidden md:flex items-center gap-4 border-l border-slate-800 pl-6">
                  <div className="flex flex-col text-center">
                    <span className="text-lg font-bold text-green-500">{showStats.ready}</span>
                    <span className="text-[8px] uppercase text-slate-500 font-black">Prontas</span>
                  </div>
                  <div className="flex flex-col text-center">
                    <span className="text-lg font-bold text-yellow-500">{showStats.needsRehearsal}</span>
                    <span className="text-[8px] uppercase text-slate-500 font-black">Ensaio</span>
                  </div>
                  <div className="flex flex-col text-center">
                    <span className="text-lg font-bold text-slate-400">{showStats.unrated}</span>
                    <span className="text-[8px] uppercase text-slate-500 font-black">Sem Notas</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
               {isFutureShow && showStats.needsRehearsal > 0 && (
                 <button 
                  onClick={() => setShowOnlyCritical(!showOnlyCritical)}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border",
                    showOnlyCritical 
                      ? "bg-yellow-500 text-black border-yellow-500 shadow-lg shadow-yellow-500/20" 
                      : "bg-slate-800 text-yellow-500 border-slate-700 hover:bg-slate-700"
                  )}
                 >
                   <AlertCircle size={14} />
                   {showOnlyCritical ? "Mostrando Críticas" : "Ver Músicas Críticas"}
                 </button>
               )}
               <button 
                onClick={() => setShowSummaryModal(true)}
                className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition-all"
                title="Ver Detalhes"
               >
                 <Trophy size={18} />
               </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "preview" ? (
                <div className="flex-1 relative bg-white">
                  <FullscreenViewer 
                    blocks={blocks} 
                    inline={true} 
                    selectedItem={selectedItem}
                    onItemChange={setSelectedItem}
                    showChords={showChords}
                    uiScale={uiScale}
                    obsScale={obsScale}
                  />
                </div>
              ) : selectedBlockIdx !== null && !selectedItem ? (
                <div className="max-w-3xl mx-auto space-y-8 p-6 pt-12 flex flex-col items-center">
                  <div className="text-center space-y-4">
                    <Database size={64} className="text-yellow-500 mx-auto opacity-50" />
                    <h3 className="text-4xl font-bold bg-gradient-to-r from-yellow-500 to-yellow-200 bg-clip-text text-transparent">
                      {blocks[selectedBlockIdx]?.name || `Bloco ${selectedBlockIdx + 1}`}
                    </h3>
                  </div>

                  {/* Block Ratings Display */}
                  <div className="w-full max-w-md bg-slate-800/30 border border-slate-700/50 p-6 rounded-3xl backdrop-blur-sm flex flex-col items-center gap-4">
                    <div className="flex flex-col items-center text-center">
                      <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-2">Média do Bloco</p>
                      <StarRating value={getBlockMedia(selectedBlockIdx)} readonly />
                      <p className="text-xs text-slate-400 mt-1">({blockRatings[selectedBlockIdx]?.totalVotos || 0} membros avaliaram)</p>
                    </div>
                    
                    <button 
                      onClick={() => setRatingModal({ type: 'block', bIdx: selectedBlockIdx })}
                      className="w-full py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 mt-2"
                    >
                      <Star size={18} fill="currentColor" />
                      {userBlockEvaluations[selectedBlockIdx] ? "Editar Minha Avaliação" : "Avaliar Bloco"}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-6 w-full max-w-md">
                    <div className="bg-slate-800/50 border border-slate-700/50 p-6 rounded-2xl backdrop-blur-sm shadow-xl flex flex-col items-center">
                      <p className="text-3xl font-bold text-white mb-1">{blocks[selectedBlockIdx] ? getSubBlocks(blocks[selectedBlockIdx].items).length : 0}</p>
                      <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">Sub-Blocos</p>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/50 p-6 rounded-2xl backdrop-blur-sm shadow-xl flex flex-col items-center">
                      <p className="text-3xl font-bold text-white mb-1">{blocks[selectedBlockIdx] ? blocks[selectedBlockIdx].items.filter(i => i.type === 'music').length : 0}</p>
                      <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">Músicas</p>
                    </div>
                  </div>

                  {/* List SubBlocks with media */}
                  <div className="w-full max-w-2xl mt-8 space-y-4">
                    <h4 className="text-sm font-bold text-slate-300 uppercase tracking-widest text-center">Médias por Sub-Bloco</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {blocks[selectedBlockIdx] && getSubBlocks(blocks[selectedBlockIdx].items).map((bq, sbIdx) => {
                         const media = getSubBlockMedia(selectedBlockIdx, sbIdx);
                         return (
                           <div 
                            key={sbIdx} 
                            onClick={() => setSelectedSubBlock({ blockIdx: selectedBlockIdx, subBlockIdx: sbIdx })}
                            className="bg-slate-800/40 border border-slate-700 hover:border-yellow-500/50 p-4 rounded-2xl transition-all cursor-pointer flex justify-between items-center group"
                           >
                              <div className="flex flex-col">
                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Sub-Bloco {selectedBlockIdx+1}.{sbIdx+1}</span>
                                <span className="text-xs text-slate-300">{bq.items.length} músicas</span>
                              </div>
                              <div className="flex flex-col items-end">
                                <div className="scale-[0.7] origin-right">
                                  <StarRating value={media} readonly />
                                </div>
                              </div>
                           </div>
                         );
                      })}
                    </div>
                  </div>
                </div>
              ) : selectedSubBlock !== null && !selectedItem ? (
                <div className="max-w-3xl mx-auto space-y-8 p-6 pt-12 flex flex-col items-center">
                   <div className="text-center space-y-4">
                    <Sparkles size={64} className="text-yellow-500 mx-auto opacity-50" />
                    <h3 className="text-4xl font-bold bg-gradient-to-r from-yellow-500 to-yellow-200 bg-clip-text text-transparent">
                      Sub-Bloco {(selectedSubBlock.blockIdx + 1)}.{ (selectedSubBlock.subBlockIdx + 1) }
                    </h3>
                  </div>

                  <div className="w-full max-w-md bg-slate-800/30 border border-slate-700/50 p-6 rounded-3xl backdrop-blur-sm flex flex-col items-center gap-4">
                    <div className="flex flex-col items-center text-center">
                      <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-2">Média do Sub-Bloco</p>
                      <StarRating value={getSubBlockMedia(selectedSubBlock.blockIdx, selectedSubBlock.subBlockIdx)} readonly />
                      <p className="text-xs text-slate-400 mt-1">({subBlockRatings[`${selectedSubBlock.blockIdx}_${selectedSubBlock.subBlockIdx}`]?.totalVotos || 0} membros avaliaram)</p>
                    </div>
                    
                    <button 
                      onClick={() => setRatingModal({ type: 'subblock', bIdx: selectedSubBlock.blockIdx, sbIdx: selectedSubBlock.subBlockIdx })}
                      className="w-full py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 mt-2"
                    >
                      <Star size={18} fill="currentColor" />
                      {userSubBlockEvaluations[`${selectedSubBlock.blockIdx}_${selectedSubBlock.subBlockIdx}`] ? "Editar Minha Avaliação" : "Avaliar Sub-Bloco"}
                    </button>
                  </div>

                  <div className="bg-slate-800/50 border border-slate-700/50 p-6 rounded-2xl backdrop-blur-sm shadow-xl flex flex-col items-center w-full max-w-xs">
                    <p className="text-3xl font-bold text-white mb-1">{getSubBlocks(blocks[selectedSubBlock.blockIdx].items)[selectedSubBlock.subBlockIdx]?.items.length || 0}</p>
                    <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">Músicas neste grupo</p>
                  </div>

                  <button 
                    onClick={() => setSelectedSubBlock(null)}
                    className="text-slate-500 hover:text-white transition-colors flex items-center gap-2 text-sm font-bold mt-4"
                  >
                    <ChevronLeft size={16} /> Voltar para o Bloco
                  </button>
                </div>
              ) : currentItem?.type === "music" ? (
                <div className="max-w-3xl mx-auto space-y-8 p-6">
                  {selectedSubBlock !== null && (
                    <motion.div 
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 mb-4 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-yellow-500 rounded-lg flex items-center justify-center shadow-lg shadow-yellow-500/20">
                          <Sparkles size={20} className="text-slate-950" />
                        </div>
                        <div>
                          <p className="text-xs font-black text-yellow-500 uppercase tracking-widest">Sub-Bloco {(selectedSubBlock.blockIdx + 1)}.{ (selectedSubBlock.subBlockIdx + 1) }</p>
                          <p className="text-slate-300 text-xs">
                            {(() => {
                              const bqs = getSubBlocks(blocks[selectedSubBlock.blockIdx].items).filter(bq => bq.items.length > 0);
                              return bqs[selectedSubBlock.subBlockIdx]?.items?.length || 0;
                            })()} músicas neste grupo
                          </p>
                        </div>
                      </div>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedSubBlock(null);
                        }}
                        className="text-slate-500 hover:text-white transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </motion.div>
                  )}
                  <div className="grid grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <h4 className="text-sm font-bold text-slate-300 uppercase tracking-wider">Informações</h4>
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Título</label>
                          <p className="text-lg font-bold">{currentItem.title}</p>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Artista</label>
                          <p className="text-slate-200">{currentItem.artist}</p>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs text-slate-300 mb-1">Tom</label>
                            <ToneSelector 
                              value={currentItem.tom || currentItem.tom_original || "C"} 
                              onChange={(val) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { tom: val })}
                              originalTone={currentItem.tom_original}
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-300 mb-1">BPM</label>
                            <input 
                              type="text" 
                              disabled={!can.setlists.edit()}
                              value={currentItem.bpm || currentItem.bpm_original || ""}
                              onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { bpm: e.target.value })}
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500 disabled:opacity-50"
                              placeholder={currentItem.bpm_original || "Ex: 120"}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Duração [min:seg]</label>
                          <input 
                            type="text" 
                            value={currentItem.duration || ""}
                            onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { duration: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500"
                            placeholder="Ex: 03:45"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-sm font-bold text-slate-300 uppercase tracking-wider">Anotações</h4>
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Observações</label>
                          <textarea 
                            disabled={!can.setlists.edit()}
                            value={currentItem.obs || ""}
                            onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { obs: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm h-20 focus:outline-none focus:ring-1 focus:ring-yellow-500 resize-none disabled:opacity-50"
                            placeholder={can.setlists.edit() ? "Ex: Solo de guitarra no final" : ""}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Introdução</label>
                          <textarea 
                            disabled={!can.setlists.edit()}
                            value={currentItem.introducao || ""}
                            onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { introducao: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm h-20 focus:outline-none focus:ring-1 focus:ring-yellow-500 resize-none disabled:opacity-50"
                            placeholder={can.setlists.edit() ? "Ex: C | G | Am | F" : ""}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Preparação</label>
                          <textarea 
                            disabled={!can.setlists.edit()}
                            value={currentItem.preparacao || ""}
                            onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { preparacao: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm h-20 focus:outline-none focus:ring-1 focus:ring-yellow-500 resize-none disabled:opacity-50"
                            placeholder={can.setlists.edit() ? "Ex: Iniciar com bateria" : ""}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {can.evaluations.visualize() && (
                    <EvaluationSection 
                      songId={currentItem.id!} 
                      onRatingUpdate={() => onRatingUpdate(currentItem.id!)} 
                      expectedRating={calculateExpectedRating(currentItem.id!)}
                    />
                  )}

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-slate-300 uppercase tracking-wider">Cifra</h4>
                      <div className="flex items-center gap-4">
                        {(can.setlists.edit() || can.songs.edit()) && (
                          <button
                            onClick={() => {
                              const originalSong = songs.find(s => s.id === currentItem.id);
                              if (originalSong) {
                                updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, {
                                  content: originalSong.content,
                                  content_simplificada: originalSong.content_simplificada,
                                  tom_original: originalSong.original_key,
                                  tom: originalSong.original_key,
                                  bpm: originalSong.bpm || "",
                                  title: originalSong.title,
                                  artist: originalSong.artist
                                });
                                toast.success("Cifra atualizada com o original!");
                              }
                            }}
                            className="text-slate-300 hover:text-yellow-400 transition-colors p-1"
                            title="Atualizar com a versão do banco"
                          >
                            <RefreshCw size={16} />
                          </button>
                        )}
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-300">Simplificada</span>
                          <button 
                            onClick={() => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { use_simplificada: !currentItem!.use_simplificada })}
                            className={cn(
                              "w-10 h-5 rounded-full transition-colors relative",
                              currentItem.use_simplificada ? "bg-yellow-500" : "bg-slate-700"
                            )}
                          >
                            <div className={cn(
                              "absolute top-1 w-3 h-3 bg-white rounded-full transition-all",
                              currentItem.use_simplificada ? "left-6" : "left-1"
                            )} />
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="relative group">
                      <textarea 
                        value={currentItem.use_simplificada ? (currentItem.content_simplificada || "") : (currentItem.content || "")}
                        onChange={(e) => {
                          if (currentItem!.use_simplificada) {
                            updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { content_simplificada: e.target.value });
                          } else {
                            updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { content: e.target.value });
                          }
                        }}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-4 font-['Courier_New'] text-sm h-[500px] focus:outline-none focus:ring-2 focus:ring-yellow-500/50 resize-none leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="max-w-md mx-auto space-y-6 pt-12">
                  <div className="text-center">
                    <FileText size={48} className="mx-auto text-zinc-700 mb-4" />
                    <h3 className="text-xl font-bold">Configurar Pausa</h3>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-200 mb-2">Rótulo da Pausa</label>
                      <input 
                        type="text" 
                        value={currentItem?.label}
                        onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { label: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-200 mb-2">Duração [min:seg]</label>
                      <input 
                        type="text" 
                        value={currentItem?.duration || ""}
                        onChange={(e) => updateItem(selectedItem!.blockIdx, selectedItem!.itemIdx, { duration: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium font-mono"
                        placeholder="01:00"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-zinc-600">
            <Music size={64} className="mb-4 opacity-20" />
            <p className="text-lg">Selecione um item para editar</p>
          </div>
        )}
      </div>

      {/* Song Picker Modal */}
      {isSongPickerOpen && (
        <SongPicker 
          songs={songs} 
          usedSongIds={blocks.flatMap(b => b.items.filter(i => i.type === "music" && i.id).map(i => i.id as string))}
          onClose={() => setIsSongPickerOpen(false)} 
          onSelect={(song) => {
            const newBlocks = [...blocks];
            const newItem: SetlistItem = {
              type: "music",
              id: song.id,
              tempId: Math.random().toString(36).substr(2, 9),
              title: song.title,
              artist: song.artist,
              tom: song.original_key,
              tom_original: song.original_key,
              bpm: song.bpm || "",
              duration: song.duration || "",
              content: song.content,
              content_simplificada: song.content_simplificada,
              use_simplificada: false,
              obs: "",
              introducao: "",
              preparacao: ""
            };

            const targetIdx = selectedBlockIdx !== null ? selectedBlockIdx : blocks.length - 1;
            if (selectedItem) {
              const { blockIdx, itemIdx } = selectedItem;
              newBlocks[blockIdx].items.splice(itemIdx + 1, 0, newItem);
              updateBlocks(newBlocks);
              setSelectedItem({ blockIdx, itemIdx: itemIdx + 1 });
            } else {
              newBlocks[targetIdx].items.push(newItem);
              updateBlocks(newBlocks);
              setSelectedItem({ blockIdx: targetIdx, itemIdx: newBlocks[targetIdx].items.length - 1 });
            }
            setIsSongPickerOpen(false);
          }}
        />
      )}

      {/* Fullscreen Viewer */}
      {isFullscreen && (
        <FullscreenViewer 
          blocks={blocks} 
          onClose={() => setIsFullscreen(false)} 
          selectedItem={selectedItem}
          onItemChange={setSelectedItem}
          onUpdate={updateItem}
          showChords={showChords}
          uiScale={uiScale}
        />
      )}

      {/* Rating Modals */}
      {ratingModal && (
        <BlockRatingModal 
          title={ratingModal.type === 'block' ? `Avaliar ${blocks[ratingModal.bIdx]?.name || 'Bloco'}` : `Avaliar Sub-Bloco ${ratingModal.bIdx+1}.${ratingModal.sbIdx!+1}`}
          initialData={ratingModal.type === 'block' ? userBlockEvaluations[ratingModal.bIdx] : userSubBlockEvaluations[`${ratingModal.bIdx}_${ratingModal.sbIdx}`]}
          saving={isSavingRating}
          onClose={() => setRatingModal(null)}
          onSave={handleSaveBlockRating}
        />
      )}

      {showSummaryModal && (
        <ShowSummaryModal 
          blocks={blocks}
          getBlockMedia={getBlockMedia}
          getSubBlockMedia={getSubBlockMedia}
          getShowMedia={getShowMedia}
          onClose={() => setShowSummaryModal(false)}
          showStats={showStats}
          isPastShow={isPastShow}
        />
      )}

      {isSubBlockPickerOpen && (
        <SavedSubBlockSelectionModal 
          savedSubBlocks={savedSubBlocks}
          onClose={() => setIsSubBlockPickerOpen(false)}
          onSelect={handleSelectSubBlockFromBank}
        />
      )}

      {isSaveSubBlockAsModalOpen !== null && (
        <SaveSubBlockAsModal 
          onClose={() => setIsSaveSubBlockAsModalOpen(null)}
          onSave={(name) => handleSaveAsNewSubBlock(isSaveSubBlockAsModalOpen.blockIdx, isSaveSubBlockAsModalOpen.subBlockIdx, name)}
          initialName={`Sub-Bloco ${isSaveSubBlockAsModalOpen.blockIdx + 1}.${isSaveSubBlockAsModalOpen.subBlockIdx + 1}`}
        />
      )}
    </div>
  );
}

function SortableItem({ 
  id, 
  item, 
  bIdx, 
  iIdx, 
  selectedItem, 
  setSelectedItem, 
  moveItem, 
  deleteItem, 
  onUpdate,
  blocks,
  setSelectedBlockIdx,
  setSelectedSubBlock,
  selectedSubBlock,
  songRatings,
  getSubBlockMedia,
  calculateExpectedRating,
  isFutureShow,
  checkSubBlockSync,
  handleUpdateSubBlockFromBank,
  handleSaveSubBlockToBank,
  setIsSaveSubBlockAsModalOpen,
  collapsedSubBlocks,
  toggleSubBlockCollapse,
  moveSubBlock
}: any) {
  const can = usePermissions();
  const [isEditingTom, setIsEditingTom] = useState(false);
  const [isEditingBpm, setIsEditingBpm] = useState(false);
  const [isEditingDuration, setIsEditingDuration] = useState(false);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);

  const expRating = useMemo(() => (item.type === 'music' && calculateExpectedRating) ? calculateExpectedRating(item.id) : null, [item.id, calculateExpectedRating, item.type]);
  
  const expectationIndicator = useMemo(() => {
    if (!isFutureShow || expRating === null) return null;
    if (expRating >= 4.0) return { icon: <Check size={10} className="text-green-500" />, label: "Pronto para o show", color: "text-green-500" };
    if (expRating < 2.0) return { icon: <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />, label: "Não recomendado", color: "text-red-500" };
    if (expRating < 3.0) return { icon: <AlertCircle size={10} className="text-red-500" />, label: "Precisa de ensaio", color: "text-red-500" };
    return null;
  }, [expRating, isFutureShow]);

  const startLongPress = (type: 'tom' | 'bpm' | 'duration') => {
    longPressTimer.current = setTimeout(() => {
      if (type === 'tom') setIsEditingTom(true);
      else if (type === 'bpm') setIsEditingBpm(true);
      else setIsEditingDuration(true);
    }, 600);
  };

  const endLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 100 : 'auto',
    opacity: isDragging ? 0.5 : 1,
  };

  const subBlocks = useMemo(() => getSubBlocks(blocks[bIdx].items), [blocks, bIdx]);
  const bqIdx = useMemo(() => subBlocks.findIndex(b => b.firstItemIdx === iIdx), [subBlocks, iIdx]);
  const bqMedia = useMemo(() => bqIdx !== -1 ? getSubBlockMedia(bIdx, bqIdx) : 0, [bqIdx, bIdx, getSubBlockMedia]);

  const bqIdxForAnyItem = useMemo(() => {
    let found = -1;
    for (let i = 0; i < subBlocks.length; i++) {
      const start = subBlocks[i].firstItemIdx;
      const end = i < subBlocks.length - 1 ? subBlocks[i+1].firstItemIdx : blocks[bIdx].items.length;
      if (iIdx >= start && iIdx < end) {
        found = i;
        break;
      }
    }
    return found;
  }, [subBlocks, iIdx, blocks, bIdx]);

  const isCollapsed = bqIdxForAnyItem !== -1 && collapsedSubBlocks?.includes(`${bIdx}-${bqIdxForAnyItem}`);

  if (isCollapsed && bqIdx === -1) {
    return <div ref={setNodeRef} style={{ display: 'none' }} />;
  }

  return (
    <div 
      ref={setNodeRef}
      style={style}
      onClick={() => {
        setSelectedItem({ blockIdx: bIdx, itemIdx: iIdx });
        if (setSelectedBlockIdx) setSelectedBlockIdx(null);
        
        if (bqIdx !== -1 && setSelectedSubBlock) {
          setSelectedSubBlock({ blockIdx: bIdx, subBlockIdx: bqIdx });
        } else if (setSelectedSubBlock) {
          setSelectedSubBlock(null);
        }
      }}
      className={cn(
        "group flex flex-col p-1 rounded-lg cursor-pointer transition-all border border-transparent",
        selectedItem?.blockIdx === bIdx && selectedItem?.itemIdx === iIdx 
          ? "bg-yellow-500/10 border-yellow-500/20 text-yellow-300" 
          : "hover:bg-slate-800 text-slate-200"
      )}
    >
      {bqIdx !== -1 && (
        <div className="flex items-center justify-between px-2 py-0.5 mb-1 bg-yellow-500/5 rounded-md border-b border-yellow-500/10">
          <div className="flex items-center gap-2">
            <span className="text-[8px] font-black uppercase tracking-tighter text-yellow-600">Sub-Bloco {bIdx+1}.{bqIdx+1}</span>
            {(() => {
              const bqItems = subBlocks[bqIdx].items;
              const syncStatus = checkSubBlockSync(bqItems);
              if (syncStatus === "synced") {
                return (
                  <div className="flex items-center gap-0.5 text-[7px] text-emerald-500 font-bold bg-emerald-500/10 px-1 py-0.2 rounded border border-emerald-500/20">
                    <Check size={8} /> SYNC
                  </div>
                );
              }
              if (syncStatus === "modified") {
                return (
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleUpdateSubBlockFromBank(bIdx, bqIdx); }}
                      className="flex items-center gap-0.5 text-[7px] text-blue-400 font-bold bg-blue-500/10 px-1 py-0.2 rounded border border-blue-500/20 hover:bg-blue-500/20 transition-all font-mono"
                      title="Restaurar versão do banco"
                    >
                      <RefreshCw size={8} /> ATUALIZAR
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleSaveSubBlockToBank(bIdx, bqIdx); }}
                      className="flex items-center gap-0.5 text-[7px] text-amber-500 font-bold bg-amber-500/10 px-1 py-0.2 rounded border border-amber-500/20 hover:bg-amber-500/20 transition-all font-mono"
                      title="Sobrescrever no banco"
                    >
                      <Save size={8} /> SALVAR
                    </button>
                  </div>
                );
              }
              return (
                <button 
                  onClick={(e) => { e.stopPropagation(); setIsSaveSubBlockAsModalOpen({ blockIdx: bIdx, subBlockIdx: bqIdx }); }}
                  className="flex items-center gap-0.5 text-[7px] text-slate-400 font-bold bg-slate-800/50 px-1 py-0.2 rounded border border-slate-700/50 hover:bg-slate-700 transition-all hover:text-yellow-500 font-mono"
                  title="Salvar como novo no banco"
                >
                  <LayoutGrid size={8} /> SALVAR NO BANCO
                </button>
              );
            })()}
          </div>
          <div className="flex items-center gap-1">
            <Star size={7} className="text-yellow-500" fill="currentColor" />
            <span className="text-[8px] font-bold text-yellow-500/80 mr-2">{bqMedia.toFixed(1)}</span>
            
            {can.setlists.edit() && (
              <>
                <button 
                  onClick={(e) => { e.stopPropagation(); toggleSubBlockCollapse(bIdx, bqIdx); }}
                  className="p-1 hover:text-yellow-400 text-slate-400 transition-colors"
                  title={isCollapsed ? "Expandir Sub-Bloco" : "Retrair Sub-Bloco"}
                >
                  {isCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                </button>
                <div className="flex items-center border-l border-slate-700/50 pl-1 ml-1 gap-0.5">
                  <button onClick={(e) => { e.stopPropagation(); moveSubBlock(bIdx, bqIdx, 'up'); }} disabled={bqIdx === 0} className="p-1 hover:text-yellow-400 text-slate-400 disabled:opacity-30 transition-colors" title="Mover Sub-Bloco para Cima"><ChevronUp size={12} /></button>
                  <button onClick={(e) => { e.stopPropagation(); moveSubBlock(bIdx, bqIdx, 'down'); }} disabled={bqIdx === subBlocks.length - 1} className="p-1 hover:text-yellow-400 text-slate-400 disabled:opacity-30 transition-colors" title="Mover Sub-Bloco para Baixo"><ChevronDown size={12} /></button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {!isCollapsed && (
        <div className="flex items-center justify-between group-item px-1">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {can.setlists.edit() && (
            <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 hover:text-yellow-400 text-slate-400 touch-none select-none">
              <GripVertical size={14} />
            </div>
          )}
          {item.type === "music" ? <Music size={14} className={cn("shrink-0", !can.setlists.edit() && "ml-2")} /> : <FileText size={14} className={cn("shrink-0", !can.setlists.edit() && "ml-2")} />}
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={cn(
                "text-xs truncate font-medium",
                expectationIndicator?.color
              )}>
                {item.type === "music" ? item.title : item.label}
              </span>
              {expectationIndicator && (
                <div title={expectationIndicator.label} className="shrink-0">
                   {expectationIndicator.icon}
                </div>
              )}
            </div>
            {(item.type === "music" || item.type === "pause") && (
              <div className="flex items-center gap-2 mt-0.5">
              {item.type === "music" && (
                <>
                  {isEditingTom ? (
                    <select 
                      autoFocus
                      disabled={!can.setlists.edit()}
                      value={item.tom || ""}
                      onBlur={() => setIsEditingTom(false)}
                      onChange={(e) => {
                        onUpdate({ tom: e.target.value });
                        setIsEditingTom(false);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="text-[10px] bg-slate-800 border border-slate-700 rounded px-1 outline-none disabled:opacity-50"
                    >
                      {TONE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : (
                    <span 
                      onDoubleClick={(e) => { 
                        if (can.setlists.edit()) {
                          e.stopPropagation(); 
                          setIsEditingTom(true); 
                        }
                      }}
                      onTouchStart={() => can.setlists.edit() && startLongPress('tom')}
                      onTouchEnd={endLongPress}
                      className={cn(
                        "text-[10px] px-1 bg-slate-800/50 rounded border border-slate-700/50 hover:border-yellow-500/50 transition-colors",
                        can.setlists.edit() && "cursor-pointer"
                      )}
                      title={can.setlists.edit() ? "Duplo clique ou segure para editar Tom" : "Tom"}
                    >
                      {item.tom || item.tom_original || "C"}
                    </span>
                  )}

                  {isEditingBpm ? (
                    <input 
                      autoFocus
                      disabled={!can.setlists.edit()}
                      type="text"
                      value={item.bpm || ""}
                      onBlur={() => setIsEditingBpm(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setIsEditingBpm(false);
                      }}
                      onChange={(e) => onUpdate({ bpm: e.target.value })}
                      onClick={(e) => e.stopPropagation()}
                      className="text-[10px] bg-slate-800 border border-slate-700 rounded px-1 w-8 outline-none disabled:opacity-50"
                    />
                  ) : (
                    <span 
                      onDoubleClick={(e) => { 
                        if (can.setlists.edit()) {
                          e.stopPropagation(); 
                          setIsEditingBpm(true); 
                        }
                      }}
                      onTouchStart={() => can.setlists.edit() && startLongPress('bpm')}
                      onTouchEnd={endLongPress}
                      className={cn(
                        "text-[10px] px-1 bg-slate-800/50 rounded border border-slate-700/50 hover:border-yellow-500/50 transition-colors",
                        can.setlists.edit() && "cursor-pointer"
                      )}
                      title={can.setlists.edit() ? "Duplo clique ou segure para editar BPM" : "BPM"}
                    >
                      {item.bpm || "BPM"}
                    </span>
                  )}

                  {songRatings && item.id && songRatings[item.id] && songRatings[item.id].totalVotos > 0 && (
                    <div 
                      className="flex items-center hover:bg-yellow-500/10 px-1 rounded transition-colors"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItem({ blockIdx: bIdx, itemIdx: iIdx });
                        setTimeout(() => {
                          const el = document.getElementById('avaliacoes-section');
                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }, 300);
                      }}
                    >
                      <div className="scale-[0.6] origin-left flex items-center">
                        <StarRating value={songRatings[item.id].geral} readonly />
                      </div>
                    </div>
                  )}

                  {isFutureShow && expRating !== null && (
                    <div className="flex items-center gap-1 bg-blue-500/10 px-1 rounded border border-blue-500/20" title="Nota Esperada">
                       <Star size={8} className="text-blue-400" fill="currentColor" />
                       <span className="text-[9px] font-bold text-blue-400">{expRating.toFixed(1)}</span>
                    </div>
                  )}
                </>
              )}

              {isEditingDuration ? (
                <input 
                  autoFocus
                  disabled={!can.setlists.edit()}
                  type="text"
                  value={item.duration || ""}
                  onBlur={() => setIsEditingDuration(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setIsEditingDuration(false);
                  }}
                  onChange={(e) => onUpdate({ duration: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  className="text-[10px] bg-slate-800 border border-slate-700 rounded px-1 w-12 outline-none disabled:opacity-50"
                  placeholder="00:00"
                />
              ) : (
                <span 
                  onDoubleClick={(e) => { 
                    if (can.setlists.edit()) {
                      e.stopPropagation(); 
                      setIsEditingDuration(true); 
                    }
                  }}
                  onTouchStart={() => can.setlists.edit() && startLongPress('duration')}
                  onTouchEnd={endLongPress}
                  className={cn(
                    "text-[10px] px-1 bg-slate-800/50 rounded border border-slate-700/50 hover:border-yellow-500/50 transition-colors text-yellow-500 font-mono",
                    can.setlists.edit() && "cursor-pointer"
                  )}
                  title={can.setlists.edit() ? "Duplo clique ou segure para editar Duração" : "Duração"}
                >
                  {item.duration || "--:--"}
                </span>
              )}
            </div>
          )}
          {item.type === "music" && (
            <div className="mt-1 flex">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ viewMode: item.viewMode === 'letras' ? 'cifras' : 'letras' });
                }}
                disabled={!can.setlists.edit()}
                className={cn(
                  "text-[9px] font-bold px-1.5 py-0.5 rounded transition-colors uppercase tracking-wider",
                  item.viewMode !== 'letras' ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/30" : "bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700 hover:text-slate-300",
                  !can.setlists.edit() && "opacity-50 cursor-not-allowed"
                )}
                title="Alternar modo de exibição (Cifras ou Letra)"
              >
                {item.viewMode !== 'letras' ? "Cifras" : "Letra"}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0 ml-2">
        {can.setlists.edit() && (
          <>
            <button onClick={(e) => { e.stopPropagation(); moveItem(bIdx, iIdx, -1); }} className="p-1 hover:text-yellow-400 text-slate-400 transition-colors"><ChevronUp size={14} /></button>
            <button onClick={(e) => { e.stopPropagation(); moveItem(bIdx, iIdx, 1); }} className="p-1 hover:text-yellow-400 text-slate-400 transition-colors"><ChevronDown size={14} /></button>
            <button onClick={(e) => { e.stopPropagation(); deleteItem(bIdx, iIdx); }} className="p-1 hover:text-red-400 text-slate-400 transition-colors"><Trash2 size={14} /></button>
          </>
        )}
      </div>
      </div>
      )}
    </div>
  );
}

function SongPicker({ songs, usedSongIds, onClose, onSelect }: { songs: Song[], usedSongIds: string[], onClose: () => void, onSelect: (song: Song) => void }) {
  const can = usePermissions();
  const [search, setSearch] = useState("");
  
  const filteredSongs = songs.filter(s => 
    !usedSongIds.includes(s.id) &&
    (s.title.toLowerCase().includes(search.toLowerCase()) || 
     s.artist.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        <div className="p-6 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-xl font-bold">Selecionar Música</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-4 border-b border-slate-800">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={18} />
            <input 
              type="text" 
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
              placeholder="Buscar por título ou artista..."
            />
          </div>
        </div>
        <div className="flex-1 overflow-auto p-2 custom-scrollbar">
          {filteredSongs.length === 0 ? (
            <div className="text-center py-12 text-slate-300">Nenhuma música encontrada.</div>
          ) : (
            filteredSongs.map(song => (
              <button 
                key={song.id}
                onClick={() => onSelect(song)}
                className="w-full text-left p-4 hover:bg-slate-800 rounded-xl transition-colors flex items-center justify-between group"
              >
                <div>
                  <p className="font-bold group-hover:text-yellow-400 transition-colors">{song.title}</p>
                  <p className="text-sm text-slate-300">{song.artist}</p>
                </div>
                <div className="text-xs px-2 py-1 bg-slate-800 border border-slate-700 rounded text-slate-200">
                  {song.original_key}
                </div>
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}

function FullscreenViewer({ 
  blocks, 
  onClose, 
  inline = false,
  selectedItem,
  onItemChange,
  onUpdate,
  showChords = true,
  uiScale = 100,
  obsScale = 100
}: { 
  blocks: Block[], 
  onClose?: () => void, 
  inline?: boolean,
  selectedItem?: { blockIdx: number, itemIdx: number } | null,
  onItemChange?: (item: { blockIdx: number, itemIdx: number } | null) => void,
  onUpdate?: (blockIdx: number, itemIdx: number, updates: Partial<SetlistItem>) => void,
  showChords?: boolean,
  uiScale?: number,
  obsScale?: number
}) {
  const flatItems = useMemo(() => {
    const items: (SetlistItem & { blockName?: string, originalBlockIdx?: number, originalItemIdx?: number })[] = [];
    blocks.forEach((b, bIdx) => {
      if (b.items.length > 0) {
        b.items.forEach((item, iIdx) => {
          items.push({ ...item, originalBlockIdx: bIdx, originalItemIdx: iIdx });
        });
        items.push({ 
          type: "pause", 
          label: "Fim de Bloco", 
          blockName: b.name, 
          id: `end-${b.name}`,
          duration: b.interval
        });
      }
    });
    return items;
  }, [blocks]);

  const effectiveScale = inline ? 100 : uiScale;
  const effectiveObsScale = inline ? 100 : obsScale;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [showExitBtn, setShowExitBtn] = useState(true);
  const [showMetronomeSettings, setShowMetronomeSettings] = useState(false);
  const [isMetronomeActive, setIsMetronomeActive] = useState(false);

  const touchStartY = useRef(0);
  const touchEndY = useRef(0);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  const metronome = useMetronome();

  useEffect(() => {
    if (selectedItem) {
      const idx = flatItems.findIndex(item => 
        item.originalBlockIdx === selectedItem.blockIdx && 
        item.originalItemIdx === selectedItem.itemIdx
      );
      if (idx !== -1) {
        setCurrentIndex(idx);
      }
    }
  }, [selectedItem, flatItems]);

  const [stopwatchStates, setStopwatchStates] = useState<Record<number, { time: number, isRunning: boolean }>>({});
  const [showSaveDurationModal, setShowSaveDurationModal] = useState(false);
  const [timeToSave, setTimeToSave] = useState("");

  const currentStopwatch = stopwatchStates[currentIndex] || { time: 0, isRunning: false };

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (currentStopwatch.isRunning) {
      interval = setInterval(() => {
        setStopwatchStates(prev => ({
          ...prev,
          [currentIndex]: {
            ...prev[currentIndex],
            time: (prev[currentIndex]?.time || 0) + 1,
            isRunning: true
          }
        }));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [currentIndex, currentStopwatch.isRunning]);

  const formatStopwatchTime = (seconds?: number) => {
    const s = seconds || 0;
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleStopStopwatch = () => {
    setStopwatchStates(prev => ({
      ...prev,
      [currentIndex]: { ...prev[currentIndex], isRunning: false }
    }));
    setTimeToSave(formatStopwatchTime(currentStopwatch.time));
    setShowSaveDurationModal(true);
  };

  const handleResetStopwatch = () => {
    setStopwatchStates(prev => ({
      ...prev,
      [currentIndex]: { time: 0, isRunning: false }
    }));
  };

  const currentItem = flatItems[currentIndex];
  const nextItem = currentIndex < flatItems.length - 1 ? flatItems[currentIndex + 1] : null;

  const goToIndex = (next: number) => {
    if (next >= 0 && next < flatItems.length) {
      const prev = currentIndex;
      
      setStopwatchStates(states => {
        const newStates = { ...states };
        const wasRunning = states[prev]?.isRunning || false;
        
        // Pause current when leaving
        if (newStates[prev]) {
          newStates[prev] = { ...newStates[prev], isRunning: false };
        } else {
          newStates[prev] = { time: 0, isRunning: false };
        }
        
        // If moving forward
        if (next > prev) {
          // Reset to zero and start automatically ONLY if it was running before
          newStates[next] = { time: 0, isRunning: wasRunning };
        } 
        // If moving backward, leave as it was (likely paused)
        else if (!newStates[next]) {
          newStates[next] = { time: 0, isRunning: false };
        }
        
        return newStates;
      });

      setCurrentIndex(next);
      const item = flatItems[next];
      if (onItemChange && item.originalBlockIdx !== undefined) {
        onItemChange({ blockIdx: item.originalBlockIdx, itemIdx: item.originalItemIdx! });
      }
    }
  };

  // Update metronome BPM when changing pages
  useEffect(() => {
    if (currentItem) {
      if (currentItem.type === "music") {
        if (currentItem.bpm) {
          const parsedBpm = parseInt(currentItem.bpm);
          if (!isNaN(parsedBpm) && parsedBpm >= 20 && parsedBpm <= 300) {
            metronome.setBpm(parsedBpm);
          }
        }
        if (isMetronomeActive && !metronome.isPlaying) {
          metronome.start();
        }
      } else {
        if (metronome.isPlaying) {
          metronome.stop();
        }
      }
    }
  }, [currentItem, isMetronomeActive, metronome.isPlaying]);

  // Stop metronome when closing viewer
  useEffect(() => {
    return () => {
      metronome.setIsPlaying(false);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        goToIndex(currentIndex + 1);
      }
      if (e.key === "ArrowLeft") {
        goToIndex(currentIndex - 1);
      }
      if (e.key === "Escape" && onClose) onClose();
      
      // Show button on keypress
      setShowExitBtn(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIndex, flatItems, onClose, onItemChange]);

  // Auto-hide button
  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (showExitBtn && !showMetronomeSettings) {
      timeout = setTimeout(() => {
        setShowExitBtn(false);
      }, 3000);
    }
    return () => clearTimeout(timeout);
  }, [showExitBtn, showMetronomeSettings]);

  const handleInteraction = () => {
    setShowExitBtn(prev => !prev);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.targetTouches[0].clientY;
    touchEndY.current = e.targetTouches[0].clientY;
    touchStartX.current = e.targetTouches[0].clientX;
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndY.current = e.targetTouches[0].clientY;
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    const deltaY = touchStartY.current - touchEndY.current;
    const deltaX = touchStartX.current - touchEndX.current;

    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
      if (deltaX > 0) {
        // Swipe left -> next
        goToIndex(currentIndex + 1);
      } else {
        // Swipe right -> prev
        goToIndex(currentIndex - 1);
      }
    } else if (deltaY > 50) {
      // Swipe up
      setShowExitBtn(true);
    }
  };

  if (!currentItem) return (
    <div className={cn("flex items-center justify-center text-zinc-400", inline ? "h-full" : "fixed inset-0 z-[200] bg-white")}>
      Nenhum item para exibir.
    </div>
  );

  return (
    <div 
      className={cn(
        "bg-white text-black flex flex-col overflow-hidden font-['Courier_New']",
        inline ? "h-full relative" : "fixed inset-0 z-[200]"
      )}
      onClick={handleInteraction}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Controls Overlay */}
      {!inline && onClose && (
        <div className={cn(
          "absolute top-6 inset-x-0 flex justify-center z-50 pointer-events-none transition-all duration-300",
          showExitBtn ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-4"
        )} style={{ zoom: effectiveScale / 100 } as React.CSSProperties}>
          <button 
            onClick={(e) => { e.stopPropagation(); onClose(); }} 
            className="flex items-center justify-center w-12 h-12 bg-black/25 text-white hover:bg-black/40 rounded-full shadow-xl transition-colors pointer-events-auto"
          >
            <X size={24} />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-hidden p-4 md:p-8 flex flex-col">
        {currentItem.type === "music" ? (
          <div className="max-w-5xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
            <div className="flex justify-between items-start border-b-2 border-zinc-200 pb-2 mb-4" style={{ zoom: effectiveScale / 100 } as React.CSSProperties}>
              <div>
                <h2 className="text-xl font-bold uppercase tracking-tight">{currentItem.title}</h2>
                <p className="text-base text-zinc-600">{currentItem.artist}</p>
              </div>
              <div className="flex gap-6 text-center">
                <div>
                  <p className="text-xs font-bold text-black uppercase">Tom</p>
                  <p className="text-xl font-bold">{currentItem.tom || currentItem.tom_original || "C"}</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-black uppercase">BPM</p>
                  <p className="text-xl font-bold">{currentItem.bpm || currentItem.bpm_original || "-"}</p>
                </div>
                {currentItem.duration && (
                  <div>
                    <p className="text-xs font-bold text-black uppercase">Duração</p>
                    <p className="text-xl font-bold">{currentItem.duration}</p>
                  </div>
                )}
              </div>
            </div>

            {currentItem.obs && (
              <div className="mb-4 text-left">
                <span className="font-bold text-black block mb-1 uppercase tracking-wider text-xs">OBSERVAÇÕES:</span>
                <p className="text-sm text-zinc-800 italic">{currentItem.obs}</p>
              </div>
            )}
            
            {currentItem.preparacao && (
              <div className="mb-4 text-left">
                <span className="font-bold text-black block mb-1 uppercase tracking-wider text-xs">PREPARAÇÃO:</span>
                <p className="text-sm text-zinc-800 italic">{currentItem.preparacao}</p>
              </div>
            )}

            <div className="flex-1 overflow-hidden">
              <FitText>
                {currentItem.introducao && (
                  <div className="mb-4 text-left">
                    <span className="font-bold text-black block mb-1 uppercase tracking-wider text-xs">INTRODUÇÃO:</span>
                    <div className="mb-2">
                      {renderContentWithBoldChords(
                        currentItem.introducao, 
                        currentItem.tom_original || "C", 
                        currentItem.tom || currentItem.tom_original || "C",
                        currentItem.viewMode ? currentItem.viewMode !== 'letras' : showChords
                      )}
                    </div>
                  </div>
                )}
                {renderContentWithBoldChords(
                  currentItem.use_simplificada && currentItem.content_simplificada ? currentItem.content_simplificada : (currentItem.content || ""), 
                  currentItem.tom_original || "C", 
                  currentItem.tom || currentItem.tom_original || "C",
                  currentItem.viewMode ? currentItem.viewMode !== 'letras' : showChords
                )}
              </FitText>
            </div>

            {nextItem ? (
              <div className="mt-4 pt-2 border-t-2 border-zinc-200 flex justify-between items-center" style={{ zoom: effectiveScale / 100 } as React.CSSProperties}>
                <div>
                  <p className="text-sm font-bold text-black uppercase">Próxima:</p>
                  <p className="text-2xl font-bold text-black">{nextItem.type === "music" ? nextItem.title : nextItem.label}</p>
                </div>
                {nextItem.type === "music" && (
                  <div className="flex gap-6 text-center">
                    <div>
                      <p className="text-xs font-bold text-black uppercase">Tom</p>
                      <p className="text-xl font-bold text-black">{nextItem.tom}</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-black uppercase">BPM</p>
                      <p className="text-xl font-bold text-black">{nextItem.bpm}</p>
                    </div>
                    {nextItem.duration && (
                      <div>
                        <p className="text-xs font-bold text-black uppercase">Duração</p>
                        <p className="text-xl font-bold text-black">{nextItem.duration}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 pt-2 border-t-2 border-zinc-200 flex justify-center items-center" style={{ zoom: effectiveScale / 100 } as React.CSSProperties}>
                <p className="text-2xl font-bold uppercase tracking-widest text-black">Fim do show</p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center" style={{ zoom: effectiveScale / 100 } as React.CSSProperties}>
            <h2 className="text-4xl md:text-6xl font-black uppercase tracking-widest text-zinc-300">{currentItem.label}</h2>
            {nextItem ? (
              <div className="mt-12 text-center">
                <p className="text-black uppercase tracking-widest mb-2">Próxima:</p>
                <p className="text-2xl md:text-3xl font-bold text-black">{nextItem.type === "music" ? nextItem.title : nextItem.label}</p>
              </div>
            ) : (
              <div className="mt-12 text-center">
                <p className="text-2xl md:text-3xl font-bold uppercase tracking-widest text-black">Fim do show</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation Areas */}
      <div 
        className="absolute inset-y-0 left-0 w-24 cursor-pointer hover:bg-black/[0.02]" 
        onClick={(e) => {
          e.stopPropagation();
          goToIndex(currentIndex - 1);
        }}
      />
      <div 
        className="absolute inset-y-0 right-0 w-24 cursor-pointer hover:bg-black/[0.02]" 
        onClick={(e) => {
          e.stopPropagation();
          goToIndex(currentIndex + 1);
        }}
      />

      {/* Metronome Bottom Bar */}
      <div className={cn(
        "absolute bottom-0 inset-x-0 bg-zinc-900 text-white p-4 flex flex-col items-center justify-center transition-transform duration-300 z-50",
        showExitBtn ? "translate-y-0" : "translate-y-full"
      )} style={{ zoom: effectiveScale / 100 } as React.CSSProperties}
      onClick={(e) => e.stopPropagation()}
      >
        <AnimatePresence>
          {showMetronomeSettings && (
            <motion.div 
              initial={{ opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: "auto", marginBottom: 16 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              className="w-full max-w-sm bg-zinc-800 rounded-xl p-4 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-sm text-zinc-300 uppercase tracking-wider">Configurações</h4>
                  <button 
                    onClick={() => {
                      metronome.saveDefaults();
                      toast.success("Padrão salvo!");
                    }}
                    className="text-xs bg-slate-600 hover:bg-slate-500 text-white px-3 py-1.5 rounded-lg transition-colors"
                  >
                    Salvar Padrão
                  </button>
                </div>
                
                <div className="grid grid-cols-2 gap-6">
                  {/* Left Column: Tom and BPM (Music only) */}
                  <div className="space-y-4">
                    {currentItem.type === "music" && onUpdate && currentItem.originalBlockIdx !== undefined && currentItem.originalItemIdx !== undefined && (
                      <>
                        <div>
                          <label className="block text-xs text-zinc-400 mb-1 font-bold uppercase">Tom Atual</label>
                          <select 
                            value={currentItem.tom || currentItem.tom_original || "C"}
                            onChange={(e) => onUpdate(currentItem.originalBlockIdx!, currentItem.originalItemIdx!, { tom: e.target.value })}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500 text-yellow-400 font-bold"
                          >
                            {TONE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-zinc-400 mb-1 font-bold uppercase">BPM</label>
                          <input 
                            type="text"
                            value={currentItem.bpm || ""}
                            onChange={(e) => onUpdate(currentItem.originalBlockIdx!, currentItem.originalItemIdx!, { bpm: e.target.value })}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500 text-yellow-400 font-bold"
                            placeholder="BPM"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Right Column: Metronome */}
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Compasso</label>
                        <select 
                          value={metronome.beatsPerMeasure}
                          onChange={(e) => metronome.setBeatsPerMeasure(parseInt(e.target.value))}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500"
                        >
                          {[2, 3, 4, 5, 6, 7, 8, 9, 12].map(n => (
                            <option key={n} value={n}>{n}/4</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Subdivisão</label>
                        <select 
                          value={metronome.subdivision}
                          onChange={(e) => metronome.setSubdivision(parseInt(e.target.value))}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-yellow-500"
                        >
                          <option value={1}>Semínima (1)</option>
                          <option value={2}>Colcheia (2)</option>
                          <option value={3}>Tercina (3)</option>
                          <option value={4}>Semicolcheia (4)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-2">Acentos</label>
                      <div className="flex gap-1 justify-center">
                        {metronome.beatStates.map((state, i) => (
                          <button
                            key={i}
                            onClick={() => metronome.toggleBeatState(i)}
                            className={cn(
                              "w-8 h-8 rounded-full flex items-center justify-center transition-all border-2 text-xs",
                              state === 2 ? "bg-red-500 border-red-400 text-white" :
                              state === 1 ? "bg-slate-500 border-slate-400 text-white" :
                              "bg-zinc-700 border-zinc-600 text-zinc-400"
                            )}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-2">Subdivisões</label>
                      <div className="flex gap-1 justify-center">
                        {metronome.subdivisionStates.map((state, i) => (
                          <button
                            key={i}
                            onClick={() => metronome.toggleSubdivisionState(i)}
                            className={cn(
                              "w-8 h-8 rounded-full flex items-center justify-center transition-all border-2 text-xs",
                              state === 2 ? "bg-red-500 border-red-400 text-white" :
                              state === 1 ? "bg-slate-500 border-slate-400 text-white" :
                              "bg-zinc-700 border-zinc-600 text-zinc-400"
                            )}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-center justify-between gap-6 w-full relative px-4">
          <div className="flex items-center gap-4">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowMetronomeSettings(!showMetronomeSettings);
              }}
              className={cn(
                "p-2 rounded-full transition-colors",
                showMetronomeSettings ? "bg-zinc-800 text-yellow-400" : "text-zinc-400 hover:text-white hover:bg-zinc-800"
              )}
            >
              <Settings size={20} />
            </button>

            <div className="flex items-center gap-2">
              <Timer size={20} className="text-slate-400" />
              <span className="font-bold text-lg">{metronome.bpm} BPM</span>
            </div>
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              if (metronome.isPlaying) {
                metronome.stop();
                setIsMetronomeActive(false);
              } else {
                metronome.start();
                setIsMetronomeActive(true);
              }
            }}
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center transition-all shadow-lg",
              metronome.isPlaying ? "bg-red-500 hover:bg-red-400 text-white" : "bg-yellow-500 hover:bg-yellow-400 text-zinc-900"
            )}
          >
            {metronome.isPlaying ? <Square size={20} className="fill-current" /> : <Play size={20} className="fill-current ml-1" />}
          </button>

          <div className="w-32" /> {/* Spacer to balance the stopwatch which is now absolute */}
        </div>
      </div>

      {/* Persistent Stopwatch Bubble */}
      <motion.div 
        layout
        initial={false}
        animate={{
          bottom: showExitBtn ? 22 : (currentStopwatch.isRunning ? 32 : -120),
          x: showExitBtn ? 0 : "-50%",
          left: showExitBtn ? "auto" : "50%",
          right: showExitBtn ? 20 : "auto",
          opacity: (showExitBtn || currentStopwatch.isRunning) ? 1 : 0,
          scale: (showExitBtn || currentStopwatch.isRunning) ? 1 : 0.8,
        }}
        transition={{ 
          type: "tween", 
          duration: 0.3, 
          ease: "easeOut" 
        }}
        className={cn(
          "fixed z-[60] flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border shadow-lg transition-colors duration-300 whitespace-nowrap overflow-visible",
          showExitBtn 
            ? "bg-zinc-800/80 border-white/5 shadow-none" 
            : "bg-zinc-950/98 border-zinc-800 backdrop-blur-2xl ring-1 ring-white/10"
        )}
        onClick={(e) => e.stopPropagation()}
        style={{ 
          zoom: effectiveScale / 100,
          minWidth: "140px"
        } as React.CSSProperties}
      >
        <div className="flex flex-col items-start pr-2.5 border-r border-zinc-700/50">
          <span className="text-[7px] text-zinc-500 uppercase font-black tracking-[0.1em] leading-none mb-0.5 flex items-center gap-1">
            <span className={cn("w-1 h-1 rounded-full", currentStopwatch.isRunning ? "bg-yellow-500 animate-pulse" : "bg-zinc-700")} />
            Timer
          </span>
          <span className={cn(
            "font-mono text-base font-bold leading-none transition-colors duration-300 tabular-nums",
            currentStopwatch.isRunning ? "text-yellow-400" : "text-white/40"
          )}>
            {formatStopwatchTime(currentStopwatch.time)}
          </span>
        </div>
        
        <div className="flex items-center gap-1.5">
          <button 
            onClick={(e) => { 
              e.stopPropagation(); 
              setStopwatchStates(prev => ({
                ...prev,
                [currentIndex]: { ...prev[currentIndex], isRunning: !currentStopwatch.isRunning }
              }));
            }}
            className={cn(
              "w-7 h-7 rounded-full flex items-center justify-center transition-all",
              currentStopwatch.isRunning 
                ? "text-yellow-500 bg-yellow-500/10 border border-yellow-500/20" 
                : "text-emerald-500 bg-emerald-500/10 border border-emerald-500/20"
            )}
          >
            {currentStopwatch.isRunning ? <Pause size={14} className="fill-current" /> : <Play size={14} className="fill-current ml-0.5" />}
          </button>
          
          <button 
            onClick={(e) => { e.stopPropagation(); handleStopStopwatch(); }}
            className="w-7 h-7 rounded-full flex items-center justify-center text-red-500 bg-red-500/10 border border-red-500/20 transition-all"
          >
            <Square size={12} className="fill-current" />
          </button>
          
          <button 
            onClick={(e) => { e.stopPropagation(); handleResetStopwatch(); }}
            className="w-6 h-6 flex items-center justify-center text-zinc-500 hover:text-white transition-all"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </motion.div>

      {/* Save Duration Modal */}
      {showSaveDurationModal && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 w-full max-w-xs shadow-2xl"
          >
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 bg-yellow-500/20 rounded-full flex items-center justify-center text-yellow-500">
                <Clock size={32} />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">Salvar Duração?</h3>
                <p className="text-sm text-zinc-400">Deseja salvar esse tempo como a duração da música?</p>
              </div>

              <div className="w-full">
                <label className="block text-xs text-zinc-500 uppercase font-bold mb-1 text-left">Duração final</label>
                <input 
                  type="text"
                  value={timeToSave}
                  onChange={(e) => setTimeToSave(e.target.value)}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-center text-2xl font-mono font-bold text-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 w-full pt-2">
                <button 
                  onClick={() => setShowSaveDurationModal(false)}
                  className="py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl font-bold transition-colors"
                >
                  Não
                </button>
                <button 
                  onClick={() => {
                    if (onUpdate && currentItem.originalBlockIdx !== undefined && currentItem.originalItemIdx !== undefined) {
                      onUpdate(currentItem.originalBlockIdx, currentItem.originalItemIdx, { duration: timeToSave });
                      toast.success("Duração salva!");
                    }
                    setShowSaveDurationModal(false);
                    setStopwatchStates(prev => ({
                      ...prev,
                      [currentIndex]: { time: 0, isRunning: false }
                    }));
                  }}
                  className="py-3 px-4 bg-yellow-500 hover:bg-yellow-400 text-zinc-900 rounded-xl font-bold transition-colors"
                >
                  Sim
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function DatabaseStatsModal({ songs, songRatings, onClose }: { songs: Song[], songRatings: Record<string, SongRatings>, onClose: () => void }) {
  const can = usePermissions();
  const stats = useMemo(() => {
    const ratingsArray = Object.values(songRatings).filter(r => r.totalVotos > 0);
    const totalSongs = songs.length;
    const avgGeral = ratingsArray.length > 0 ? ratingsArray.reduce((acc, curr) => acc + curr.geral, 0) / ratingsArray.length : 0;
    
    const sortedRatings = [...ratingsArray].sort((a, b) => b.geral - a.geral);
    const bestRatedEntry = sortedRatings[0];
    const worstRatedEntry = sortedRatings[sortedRatings.length - 1];

    const bestSong = songs.find(s => s.id === Object.keys(songRatings).find(id => songRatings[id] === bestRatedEntry));
    const worstSong = songs.find(s => s.id === Object.keys(songRatings).find(id => songRatings[id] === worstRatedEntry));

    const readyCount = ratingsArray.filter(r => r.geral >= 4.0).length;
    const criticalCount = ratingsArray.filter(r => r.geral < 3.0).length;
    
    const activeRemindersCount = songs.filter(s => s.dataProximoLembrete && new Date(s.dataProximoLembrete) <= new Date()).length;
    const totalWithReminders = songs.filter(s => s.dataProximoLembrete).length;

    // Distribution for chart
    const distribution = [
      { name: '1-2', count: ratingsArray.filter(r => r.geral >= 1 && r.geral < 2).length, fill: '#ef4444' },
      { name: '2-3', count: ratingsArray.filter(r => r.geral >= 2 && r.geral < 3).length, fill: '#f59e0b' },
      { name: '3-4', count: ratingsArray.filter(r => r.geral >= 3 && r.geral < 4).length, fill: '#3b82f6' },
      { name: '4-5', count: ratingsArray.filter(r => r.geral >= 4).length, fill: '#22c55e' },
    ];

    return {
      totalSongs,
      avgGeral,
      bestSong,
      worstSong,
      readyCount,
      criticalCount,
      activeRemindersCount,
      totalWithReminders,
      distribution
    };
  }, [songs, songRatings]);

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col p-8 space-y-8 max-h-[90vh]"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-2xl font-bold text-yellow-500 flex items-center gap-3">
            <Database size={28} /> Estatísticas do Repertório
          </h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-400"><X size={24} /></button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
           <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-800 flex flex-col items-center justify-center text-center">
             <span className="text-[10px] uppercase font-black tracking-widest text-slate-400 mb-2">Média Geral</span>
             <p className="text-4xl font-black text-yellow-500">{stats.avgGeral.toFixed(1)}</p>
             <div className="mt-2 scale-75">
               <StarRating value={stats.avgGeral} readonly />
             </div>
           </div>
           
           <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-800 flex flex-col items-center justify-center text-center">
             <span className="text-[10px] uppercase font-black tracking-widest text-slate-400 mb-2">Prontas (≥ 4.0)</span>
             <p className="text-4xl font-black text-green-500">{stats.readyCount}</p>
             <p className="text-[10px] text-slate-500 font-bold mt-1">{((stats.readyCount / stats.totalSongs) * 100).toFixed(0)}% do total</p>
           </div>

           <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-800 flex flex-col items-center justify-center text-center">
             <span className="text-[10px] uppercase font-black tracking-widest text-slate-400 mb-2">Críticas (&lt; 3.0)</span>
             <p className="text-4xl font-black text-red-500">{stats.criticalCount}</p>
             <p className="text-[10px] text-slate-500 font-bold mt-1">{((stats.criticalCount / stats.totalSongs) * 100).toFixed(0)}% do total</p>
           </div>

           <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-800 flex flex-col items-center justify-center text-center">
             <span className="text-[10px] uppercase font-black tracking-widest text-slate-400 mb-2">Lembretes Ativos</span>
             <p className="text-4xl font-black text-blue-400">{stats.activeRemindersCount}</p>
             <p className="text-[10px] text-slate-500 font-bold mt-1">{stats.totalWithReminders} total definidos</p>
           </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           <div className="bg-slate-800/30 p-6 rounded-3xl border border-slate-800">
             <h4 className="text-xs font-black uppercase text-slate-500 tracking-widest mb-6">Destaques</h4>
             <div className="space-y-6">
                <div className="flex items-center gap-4">
                   <div className="w-10 h-10 rounded-xl bg-green-500/10 flex items-center justify-center text-green-500">
                     <TrendingUp size={20} />
                   </div>
                   <div>
                     <p className="text-[10px] uppercase font-bold text-slate-500">Melhor Avaliada</p>
                     <p className="font-bold text-white">{stats.bestSong?.title || "—"}</p>
                     {stats.bestSong && <p className="text-xs text-slate-400">{stats.bestSong.artist}</p>}
                   </div>
                </div>
                <div className="flex items-center gap-4">
                   <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center text-red-500">
                     <TrendingDown size={20} />
                   </div>
                   <div>
                     <p className="text-[10px] uppercase font-bold text-slate-500">Pior Avaliada</p>
                     <p className="font-bold text-white">{stats.worstSong?.title || "—"}</p>
                     {stats.worstSong && <p className="text-xs text-slate-400">{stats.worstSong.artist}</p>}
                   </div>
                </div>
             </div>
           </div>

           <div className="bg-slate-800/30 p-6 rounded-3xl border border-slate-800">
             <h4 className="text-xs font-black uppercase text-slate-500 tracking-widest mb-4">Distribuição de Notas</h4>
             <div className="h-48 w-full">
               <ResponsiveContainer width="100%" height="100%">
                 <BarChart data={stats.distribution}>
                   <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                   <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                   <YAxis stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                   <Tooltip 
                     cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                     contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px' }}
                   />
                   <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                     {stats.distribution.map((entry, index) => (
                       <Cell key={`cell-${index}`} fill={entry.fill} />
                     ))}
                   </Bar>
                 </BarChart>
               </ResponsiveContainer>
             </div>
           </div>
        </div>

        <div className="bg-yellow-500/5 p-4 rounded-xl border border-yellow-500/10 text-center">
           <p className="text-xs text-slate-400">
             Baseado em <span className="text-yellow-500 font-bold">{Object.values(songRatings).reduce((acc, curr) => acc + curr.totalVotos, 0)}</span> avaliações individuais de membros.
           </p>
        </div>
      </motion.div>
    </div>
  );
}

function DatabaseScreen({ songs, onRefresh, aiModel, customApiKey, onShowHistory, songRatings, activeGroupId }: { 
  songs: Song[], 
  onRefresh: () => void, 
  aiModel: string, 
  customApiKey: string,
  onShowHistory: (song: Song) => void,
  songRatings: Record<string, SongRatings>,
  activeGroupId: string | null
}) {
  const can = usePermissions();
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [songToDelete, setSongToDelete] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterArtist, setFilterArtist] = useState<string[]>([]);
  const [filterTom, setFilterTom] = useState<string[]>([]);
  const [filterBpm, setFilterBpm] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<"title" | "artist" | "tom" | "bpm" | "best" | "worst" | "recent" | "needs-rehearsal">("title");
  const [filterType, setFilterType] = useState<"all" | "active-reminders" | "critical" | "unrated">("all");
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [editingSong, setEditingSong] = useState<Partial<Song> | null>(null);
  const [isProcessingOCR, setIsProcessingOCR] = useState(false);
  const [fullscreenField, setFullscreenField] = useState<"content" | "content_simplificada" | null>(null);
  const [showStats, setShowStats] = useState(false);

  const [ocrImageContent, setOcrImageContent] = useState<string | null>(null);
  const [ocrImageSimplificada, setOcrImageSimplificada] = useState<string | null>(null);
  const [ocrFileContent, setOcrFileContent] = useState<File | null>(null);
  const [ocrFileSimplificada, setOcrFileSimplificada] = useState<File | null>(null);

  const [activeOCRField, setActiveOCRField] = useState<"content" | "content_simplificada">("content");

  const [ocrSuggestion, setOcrSuggestion] = useState<{ tone: string, reason: string, field: "content" | "content_simplificada", title?: string, artist?: string, applyTitle?: boolean, applyArtist?: boolean } | null>(null);

  const uniqueArtists = useMemo(() => {
    const allArtists = songs.flatMap(s => (s.artist || "").split(";").map(a => a.trim()));
    return Array.from(new Set(allArtists)).filter(Boolean).sort();
  }, [songs]);
  const uniqueTones = useMemo(() => Array.from(new Set(songs.map(s => s.original_key))).filter(Boolean).sort(), [songs]);
  const uniqueBpms = useMemo(() => Array.from(new Set(songs.map(s => s.bpm))).filter(Boolean).sort(), [songs]);

  useEffect(() => {
    setFilterArtist(prev => prev.filter(a => uniqueArtists.includes(a)));
  }, [uniqueArtists]);

  useEffect(() => {
    setFilterTom(prev => prev.filter(t => uniqueTones.includes(t)));
  }, [uniqueTones]);

  useEffect(() => {
    setFilterBpm(prev => prev.filter(b => uniqueBpms.includes(b)));
  }, [uniqueBpms]);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>, field: "content" | "content_simplificada") => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onloadend = () => {
      if (field === "content") {
        setOcrImageContent(reader.result as string);
        setOcrFileContent(file);
      } else {
        setOcrImageSimplificada(reader.result as string);
        setOcrFileSimplificada(file);
      }
    };
    reader.readAsDataURL(file);
  };

  const clearOCRImages = () => {
    setOcrImageContent(null);
    setOcrImageSimplificada(null);
    setOcrFileContent(null);
    setOcrFileSimplificada(null);
  };

  const handleOCRExtraction = async (targetField: "content" | "content_simplificada") => {
    const preview = targetField === "content" ? ocrImageContent : ocrImageSimplificada;
    const file = targetField === "content" ? ocrFileContent : ocrFileSimplificada;
    
    if (!preview || !file) {
      toast.error("Por favor, importe uma imagem primeiro.");
      return;
    }

    setIsProcessingOCR(true);
    const loadingToast = toast.loading(`Analisando imagem com ${aiModel}...`);

    try {
      const base64Data = preview.split(",")[1];
      const hasTitleOrArtist = !!editingSong?.title || !!editingSong?.artist;
      const parsed = await gemini.extractCifraFromImage(
        base64Data,
        file.type,
        aiModel,
        { title: editingSong?.title, artist: editingSong?.artist },
        customApiKey
      );
      
      setEditingSong(prev => prev ? { ...prev, [targetField]: parsed.cifra } : { title: "", artist: "", original_key: "C", [targetField]: parsed.cifra });
      
      if (parsed.tomSugerido && parsed.motivoTom) {
          setOcrSuggestion({
            tone: parsed.tomSugerido,
            reason: parsed.motivoTom,
            field: targetField,
            title: parsed.titulo,
            artist: parsed.artista,
            applyTitle: !hasTitleOrArtist && !!parsed.titulo,
            applyArtist: !hasTitleOrArtist && !!parsed.artista
          });
          toast.success("Transcrição concluída!", { id: loadingToast });
        } else {
          toast.success("Transcrição concluída!", { id: loadingToast });
        }
    } catch (error) {
      console.error(error);
      toast.error("Erro na transcrição", { id: loadingToast });
    } finally {
      setIsProcessingOCR(false);
    }
  };

  const filteredSongs = songs
    .filter(s => {
      const basic = (s.title.toLowerCase().includes(search.toLowerCase()) || 
       s.artist.toLowerCase().includes(search.toLowerCase())) &&
      (filterArtist.length === 0 || filterArtist.some(fa => (s.artist || "").split(";").map(a => a.trim()).includes(fa))) &&
      (filterTom.length === 0 || filterTom.includes(s.original_key)) &&
      (filterBpm.length === 0 || filterBpm.includes(s.bpm || ""));

      if (!basic) return false;

      const rating = songRatings[s.id];
      if (filterType === "active-reminders") return s.dataProximoLembrete && new Date(s.dataProximoLembrete) <= new Date();
      if (filterType === "critical") return rating && rating.totalVotos > 0 && rating.geral < 3.0;
      if (filterType === "unrated") return !rating || rating.totalVotos === 0;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "artist") return a.artist.localeCompare(b.artist);
      if (sortBy === "tom") return a.original_key.localeCompare(b.original_key);
      if (sortBy === "bpm") return (a.bpm || "").localeCompare(b.bpm || "");
      
      const rA = songRatings[a.id];
      const rB = songRatings[b.id];

      if (sortBy === "best") return (rB?.geral || 0) - (rA?.geral || 0);
      if (sortBy === "worst") return (rA?.geral || 0) - (rB?.geral || 0);
      if (sortBy === "recent") return (b.created_at || "").localeCompare(a.created_at || "");
      if (sortBy === "needs-rehearsal") return (a.medianaHistorica || 0) - (b.medianaHistorica || 0);

      return 0;
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSong || isSaving) return;

    setIsSaving(true);
    try {
      if (editingSong.id) {
        await api.updateSong(editingSong.id, editingSong, activeGroupId || undefined);
        toast.success("Música atualizada!");
      } else {
        await api.createSong(editingSong, activeGroupId || undefined);
        toast.success("Música criada!");
      }
      setIsAdding(false);
      setEditingSong(null);
      clearOCRImages();
      onRefresh();
    } catch (error) {
      toast.error("Erro ao salvar música");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    setSongToDelete(id);
  };

  const confirmDelete = async () => {
    if (songToDelete) {
      try {
        await api.deleteSong(songToDelete, activeGroupId || undefined);
        toast.success("Música excluída!");
        onRefresh();
      } catch (error) {
        toast.error("Erro ao excluir música");
      } finally {
        setSongToDelete(null);
      }
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-8 max-w-6xl mx-auto"
    >
      <div className="flex justify-between items-center mb-8">
        <div>
          <h2 className="text-3xl font-bold">Banco de Músicas</h2>
          <p className="text-slate-400">Gerencie seu repertório completo.</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={() => setShowStats(true)}
            className="flex items-center justify-center p-3 bg-slate-800 hover:bg-slate-700 text-yellow-500 rounded-xl transition-all border border-slate-700 shadow-lg"
            title="Estatísticas"
          >
            <Database size={24} />
          </button>
          {can.songs.create() && (
            <button 
              onClick={() => { setEditingSong({ title: "", artist: "", content: "", original_key: "C" }); setIsAdding(true); clearOCRImages(); }}
              className="flex items-center gap-2 px-6 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all shadow-lg shadow-yellow-500/20"
            >
              <Plus size={20} /> Nova Música
            </button>
          )}
        </div>
      </div>

      <div className="mb-6 space-y-4">
        <div className="flex gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={20} />
            <input 
              type="text" 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-2xl pl-12 pr-4 py-4 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
              placeholder="Buscar por título ou artista..."
            />
          </div>
          
          <div className="w-64">
            <label className="block text-xs text-slate-400 mb-1 uppercase font-black tracking-widest">Ordenar por</label>
            <select 
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-yellow-500 appearance-none text-sm transition-all"
            >
              <option value="title">Título</option>
              <option value="artist">Artista</option>
              <option value="tom">Tom</option>
              <option value="bpm">BPM</option>
              <option value="best">Melhor Avaliação</option>
              <option value="worst">Pior Avaliação</option>
              <option value="recent">Mais Recentes</option>
              <option value="needs-rehearsal">Precisa de Ensaio</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 items-end bg-slate-900/50 p-6 rounded-3xl border border-slate-800">
          <MultiSelectDropdown 
            label="Filtrar por Artista" 
            options={uniqueArtists} 
            selected={filterArtist} 
            onChange={setFilterArtist} 
          />
          <MultiSelectDropdown 
            label="Filtrar por Tom" 
            options={uniqueTones} 
            selected={filterTom} 
            onChange={setFilterTom} 
          />
          
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs text-slate-400 mb-1 uppercase font-black tracking-widest">Tipo de Filtro</label>
            <div className="flex gap-2 p-1 bg-slate-800 rounded-xl">
               {[
                 { id: 'all', label: 'Tudo' },
                 { id: 'active-reminders', label: 'Lembretes' },
                 { id: 'critical', label: 'Críticas' },
                 { id: 'unrated', label: 'Sem Nota' }
               ].map(opt => (
                 <button 
                  key={opt.id}
                  onClick={() => setFilterType(opt.id as any)}
                  className={cn(
                    "flex-1 px-2 py-1.5 rounded-lg text-xs font-bold transition-all",
                    filterType === opt.id ? "bg-yellow-500 text-slate-950 shadow-md" : "text-slate-400 hover:text-white"
                  )}
                 >
                   {opt.label}
                 </button>
               ))}
            </div>
          </div>

          {(filterArtist.length > 0 || filterTom.length > 0 || filterBpm.length > 0 || filterType !== 'all') && (
            <button 
              onClick={() => { setFilterArtist([]); setFilterTom([]); setFilterBpm([]); setSearch(""); setFilterType("all"); }}
              className="text-xs font-bold text-red-400 hover:text-red-300 transition-colors flex items-center gap-1 px-4 py-2 border border-red-500/20 rounded-xl hover:bg-red-500/5"
            >
              <X size={14} /> Limpar Filtros
            </button>
          )}
        </div>
      </div>

      <div className="bg-slate-900/50 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full min-w-[800px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-800/50 text-slate-400 text-[10px] uppercase font-black tracking-[0.2em]">
              <th className="px-6 py-5 font-black">Música</th>
              <th className="px-6 py-5 font-black text-center">Avaliação</th>
              <th className="px-6 py-5 font-black text-center">Tendência</th>
              <th className="px-6 py-5 font-black text-center">Tom/BPM</th>
              <th className="px-6 py-5 font-black text-center">Reminder</th>
              <th className="px-6 py-5 font-black text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {filteredSongs.map(song => {
              const sr = songRatings[song.id] || { geral: 0, totalVotos: 0 };
              const isOverdue = song.dataProximoLembrete && new Date(song.dataProximoLembrete) <= new Date();
              const nextDate = song.dataProximoLembrete ? new Date(song.dataProximoLembrete).toLocaleDateString() : null;
              
              const tendency = sr.geral > (song.medianaHistorica || 0) ? 'up' : (sr.geral < (song.medianaHistorica || 0) ? 'down' : 'stable');

              return (
                <tr 
                  key={song.id} 
                  onClick={() => {
                    const nextId = selectedSongId === song.id ? null : song.id;
                    setSelectedSongId(nextId);
                  }}
                  className={cn(
                    "transition-all group cursor-pointer relative",
                    selectedSongId === song.id 
                      ? "bg-yellow-500/15 ring-2 ring-yellow-500/40 ring-inset shadow-[inset_0_0_20px_rgba(234,179,8,0.1)]" 
                      : "hover:bg-slate-800/40"
                  )}
                >
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      {selectedSongId === song.id && (
                        <div className="w-1 h-8 bg-yellow-500 rounded-full animate-in fade-in zoom-in duration-300" />
                      )}
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "font-bold text-lg transition-colors leading-tight",
                            selectedSongId === song.id ? "text-yellow-400" : "text-slate-100 group-hover:text-yellow-400"
                          )}>{song.title}</span>
                          {selectedSongId === song.id && (
                            <Check size={16} className="text-yellow-500 animate-in zoom-in duration-300" />
                          )}
                        </div>
                        <span className="text-sm text-slate-400 italic font-medium">{song.artist}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-5 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <div className="scale-75">
                        <StarRating value={sr.geral} readonly />
                      </div>
                      <span className="text-xs font-black text-yellow-500 opacity-70">{sr.geral.toFixed(1)} <span className="text-slate-500 font-bold ml-1 text-[10px]">{sr.totalVotos}v</span></span>
                    </div>
                  </td>
                  <td className="px-6 py-5 text-center">
                    {sr.totalVotos > 0 ? (
                      <div className={cn(
                        "inline-flex items-center justify-center w-8 h-8 rounded-full border",
                        tendency === 'up' ? "text-green-500 border-green-500/20 bg-green-500/5" :
                        tendency === 'down' ? "text-red-500 border-red-500/20 bg-red-500/5" :
                        "text-slate-500 border-slate-700 bg-slate-800/50"
                      )} title={tendency === 'up' ? 'Melhorando' : tendency === 'down' ? 'Abaixo da mediana' : 'Estável'}>
                        {tendency === 'up' ? <TrendingUp size={16} /> : tendency === 'down' ? <TrendingDown size={16} /> : <Minus size={16} />}
                      </div>
                    ) : <span className="text-slate-700">—</span>}
                  </td>
                  <td className="px-6 py-5 text-center">
                    <div className="flex flex-col items-center gap-1.5">
                      <span className="text-[10px] font-black px-2 py-1 bg-slate-800 rounded-lg border border-slate-700 text-slate-300">
                        {song.original_key}
                      </span>
                      <span className="text-xs font-bold text-slate-500">{song.bpm ? `${song.bpm} BPM` : "-"}</span>
                    </div>
                  </td>
                  <td className="px-6 py-5 text-center">
                    <button 
                      onClick={(e) => { e.stopPropagation(); onShowHistory(song); }}
                      className={cn(
                        "p-2.5 rounded-2xl transition-all flex items-center justify-center mx-auto border shadow-sm group/btn",
                        isOverdue 
                        ? "text-yellow-500 bg-yellow-500/10 animate-pulse border-yellow-500/30" 
                        : (nextDate ? "text-blue-400 bg-blue-500/5 border-blue-500/10 hover:border-blue-500/30" : "text-slate-600 bg-slate-800/50 border-slate-700 hover:text-slate-400")
                      )}
                      title={nextDate ? `Próximo ensaio: ${nextDate}` : "Sem lembrete definido. Avalie para ativar."}
                    >
                      <Bell size={20} fill={isOverdue ? "currentColor" : "none"} className="group-hover/btn:scale-110 transition-transform" />
                    </button>
                  </td>
                  <td className="px-6 py-5 text-right">
                    <div className={cn(
                      "flex justify-end gap-2 md:gap-3 transition-all duration-300",
                      selectedSongId === song.id 
                        ? "opacity-100 translate-x-0 visible" 
                        : "opacity-100 md:opacity-0 md:group-hover:opacity-100 translate-x-0 md:translate-x-2 md:group-hover:translate-x-0"
                    )}>
                      {can.songs.edit() && (
                        <button 
                          onClick={(e) => { e.stopPropagation(); setEditingSong(song); setIsAdding(true); }}
                          className="p-2 md:p-3 text-slate-400 hover:text-yellow-400 bg-slate-800/50 border border-slate-700 hover:border-yellow-500/30 rounded-xl md:rounded-2xl transition-all shadow-md"
                          title="Editar"
                        >
                          <Edit2 size={18} />
                        </button>
                      )}
                      {can.songs.delete() && (
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDelete(song.id); }}
                          className="p-2 md:p-3 text-slate-400 hover:text-red-400 bg-slate-800/50 border border-slate-700 hover:border-red-500/30 rounded-xl md:rounded-2xl transition-all shadow-md"
                          title="Excluir"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredSongs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-24 text-center">
                  <div className="flex flex-col items-center gap-3 text-slate-500">
                    <Search size={48} className="opacity-10" />
                    <p className="italic font-medium">Nenhuma música encontrada para os filtros selecionados.</p>
                    <button 
                      onClick={() => { setFilterArtist([]); setFilterTom([]); setFilterBpm([]); setSearch(""); setFilterType("all"); }}
                      className="text-yellow-500 text-xs font-bold uppercase tracking-widest hover:underline"
                    >
                      Limpar todos os filtros
                    </button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      {showStats && (
        <DatabaseStatsModal 
          songs={songs} 
          songRatings={songRatings} 
          onClose={() => setShowStats(false)} 
        />
      )}

      {/* Add/Edit Modal */}
      {isAdding && editingSong && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setIsAdding(false)}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-4xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="p-6 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xl font-bold">{editingSong.id ? "Editar Música" : "Nova Música"}</h3>
              <button onClick={() => { setIsAdding(false); clearOCRImages(); }} className="p-2 hover:bg-slate-800 rounded-lg"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="flex-1 overflow-auto p-6 space-y-6 custom-scrollbar">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">Título</label>
                    <input 
                      type="text" 
                      required
                      value={editingSong.title}
                      onChange={(e) => setEditingSong({ ...editingSong, title: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">Artista</label>
                    <input 
                      type="text" 
                      value={editingSong.artist}
                      onChange={(e) => setEditingSong({ ...editingSong, artist: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">Tom Original</label>
                    <ToneSelector 
                      value={editingSong.original_key || "C"} 
                      onChange={(val) => setEditingSong({ ...editingSong, original_key: val })} 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">BPM</label>
                    <input 
                      type="text" 
                      value={editingSong.bpm || ""}
                      onChange={(e) => setEditingSong({ ...editingSong, bpm: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                      placeholder="Ex: 120"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">Duração [min:seg]</label>
                    <input 
                      type="text" 
                      value={editingSong.duration || ""}
                      onChange={(e) => setEditingSong({ ...editingSong, duration: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                      placeholder="Ex: 03:45"
                    />
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-200">Cifra Original</label>
                      <button type="button" onClick={() => setFullscreenField("content")} className="text-slate-300 hover:text-yellow-400 p-1"><Maximize2 size={14} /></button>
                    </div>
                    <textarea 
                      required
                      value={editingSong.content}
                      onChange={(e) => setEditingSong({ ...editingSong, content: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 font-['Courier_New'] text-sm h-[200px] focus:outline-none focus:ring-2 focus:ring-yellow-500 resize-none"
                      placeholder="Use | no início das linhas de acordes"
                    />
                    <div className="mt-2 space-y-2">
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => handleFileImport(e, "content")}
                        className="hidden" 
                        id="ocr-import-content" 
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <label 
                          htmlFor="ocr-import-content"
                          className="flex-1 py-2.5 border border-slate-700 bg-slate-800 hover:bg-slate-700 rounded-xl text-[10px] uppercase font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          <ImageIcon size={14} className="text-yellow-400" /> 
                          {ocrImageContent ? "Alterar Imagem" : "Importar Imagem"}
                        </label>
                        {ocrImageContent && (
                          <button
                            type="button"
                            onClick={() => handleOCRExtraction("content")}
                            disabled={isProcessingOCR}
                            className={cn(
                              "flex-1 py-2.5 rounded-xl text-[10px] uppercase font-bold flex items-center justify-center gap-2 transition-all",
                              isProcessingOCR ? "bg-slate-800 opacity-50 cursor-not-allowed" : "bg-yellow-500 hover:bg-yellow-400 text-slate-950 shadow-[0_0_15px_rgba(234,179,8,0.2)]"
                            )}
                          >
                            {isProcessingOCR ? <RefreshCw size={14} className="animate-spin text-slate-950" /> : <Sparkles size={14} className="text-slate-950" />}
                            Extrair (OCR)
                          </button>
                        )}
                      </div>
                      {ocrImageContent && !isProcessingOCR && (
                        <div className="text-[10px] text-slate-400 flex items-center justify-between px-1">
                          <span className="truncate max-w-[150px] italic">Pronto: {ocrFileContent?.name}</span>
                          <button type="button" onClick={() => { setOcrImageContent(null); setOcrFileContent(null); }} className="text-red-400 hover:text-red-300">Remover</button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-200">Cifra Simplificada (Opcional)</label>
                      <button type="button" onClick={() => setFullscreenField("content_simplificada")} className="text-slate-300 hover:text-yellow-400 p-1"><Maximize2 size={14} /></button>
                    </div>
                    <textarea 
                      value={editingSong.content_simplificada || ""}
                      onChange={(e) => setEditingSong({ ...editingSong, content_simplificada: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 font-['Courier_New'] text-sm h-[200px] focus:outline-none focus:ring-2 focus:ring-yellow-500 resize-none"
                      placeholder="Cole a cifra simplificada aqui..."
                    />
                    <div className="mt-2 space-y-2">
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => handleFileImport(e, "content_simplificada")}
                        className="hidden" 
                        id="ocr-import-simplificada" 
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <label 
                          htmlFor="ocr-import-simplificada"
                          className="flex-1 py-2.5 border border-slate-700 bg-slate-800 hover:bg-slate-700 rounded-xl text-[10px] uppercase font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          <ImageIcon size={14} className="text-yellow-400" /> 
                          {ocrImageSimplificada ? "Alterar Imagem" : "Importar Imagem"}
                        </label>
                        {ocrImageSimplificada && (
                          <button
                            type="button"
                            onClick={() => handleOCRExtraction("content_simplificada")}
                            disabled={isProcessingOCR}
                            className={cn(
                              "flex-1 py-2.5 rounded-xl text-[10px] uppercase font-bold flex items-center justify-center gap-2 transition-all",
                              isProcessingOCR ? "bg-slate-800 opacity-50 cursor-not-allowed" : "bg-yellow-500 hover:bg-yellow-400 text-slate-950 shadow-[0_0_15px_rgba(234,179,8,0.2)]"
                            )}
                          >
                            {isProcessingOCR ? <RefreshCw size={14} className="animate-spin text-slate-950" /> : <Sparkles size={14} className="text-slate-950" />}
                            Extrair (OCR)
                          </button>
                        )}
                      </div>
                      {ocrImageSimplificada && !isProcessingOCR && (
                        <div className="text-[10px] text-slate-400 flex items-center justify-between px-1">
                          <span className="truncate max-w-[150px] italic">Pronto: {ocrFileSimplificada?.name}</span>
                          <button type="button" onClick={() => { setOcrImageSimplificada(null); setOcrFileSimplificada(null); }} className="text-red-400 hover:text-red-300">Remover</button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex gap-4 pt-4">
                <button 
                  type="button"
                  onClick={() => { setIsAdding(false); clearOCRImages(); }}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSaving}
                  className={cn(
                    "flex-1 py-3 rounded-xl font-bold transition-all",
                    isSaving 
                      ? "bg-yellow-600 text-slate-950/70 cursor-not-allowed" 
                      : "bg-yellow-500 hover:bg-yellow-400 text-slate-950"
                  )}
                >
                  {isSaving ? "Salvando..." : "Salvar Música"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {fullscreenField && editingSong && (
        <div className="fixed inset-0 z-[300] bg-slate-950 flex flex-col">
          <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900">
            <h3 className="font-bold text-lg">{fullscreenField === "content" ? "Cifra Original" : "Cifra Simplificada"}</h3>
            <button type="button" onClick={() => setFullscreenField(null)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg"><X size={20}/></button>
          </div>
          <textarea
            value={editingSong[fullscreenField] || ""}
            onChange={(e) => setEditingSong({ ...editingSong, [fullscreenField]: e.target.value })}
            className="flex-1 w-full bg-slate-950 text-slate-50 p-6 font-['Courier_New'] text-[11px] focus:outline-none resize-none custom-scrollbar overflow-x-auto whitespace-pre"
            placeholder="Edite a cifra aqui..."
            wrap="off"
          />
        </div>
      )}

      {ocrSuggestion && (
        <div 
          className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setOcrSuggestion(null)}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl overflow-hidden flex flex-col"
          >
            <div className="p-6 border-b border-slate-800">
              <h3 className="text-xl font-bold text-yellow-500 mb-2 flex items-center gap-2"><Sparkles size={20} /> Sugestão da IA</h3>
              <p className="text-sm text-slate-200 mb-4"><strong>Tom sugerido: {ocrSuggestion.tone}</strong><br/>{ocrSuggestion.reason}</p>
              
              {(ocrSuggestion.title || ocrSuggestion.artist) && (
                <div className="space-y-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <p className="text-sm font-bold text-slate-200">Informações identificadas:</p>
                  {ocrSuggestion.title && (
                    <label className="flex items-center gap-3 cursor-pointer group">
                      <input 
                        type="checkbox" 
                        checked={ocrSuggestion.applyTitle} 
                        onChange={(e) => setOcrSuggestion({...ocrSuggestion, applyTitle: e.target.checked})} 
                        className="w-5 h-5 rounded bg-slate-900 border-slate-700 text-yellow-500 focus:ring-yellow-500" 
                      />
                      <span className="text-sm text-slate-100 group-hover:text-white transition-colors">
                        Título: <strong className="text-yellow-400">{ocrSuggestion.title}</strong>
                      </span>
                    </label>
                  )}
                  {ocrSuggestion.artist && (
                    <label className="flex items-center gap-3 cursor-pointer group">
                      <input 
                        type="checkbox" 
                        checked={ocrSuggestion.applyArtist} 
                        onChange={(e) => setOcrSuggestion({...ocrSuggestion, applyArtist: e.target.checked})} 
                        className="w-5 h-5 rounded bg-slate-900 border-slate-700 text-yellow-500 focus:ring-yellow-500" 
                      />
                      <span className="text-sm text-slate-100 group-hover:text-white transition-colors">
                        Artista: <strong className="text-yellow-400">{ocrSuggestion.artist}</strong>
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>
            <div className="p-6 bg-slate-950 flex flex-col gap-4">
              <p className="text-sm font-bold text-center">Gostaria de aplicar estas sugestões?</p>
              <div className="flex gap-4">
                <button 
                  onClick={() => setOcrSuggestion(null)}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold transition-all"
                >
                  Ignorar
                </button>
                <button 
                  onClick={() => {
                    setEditingSong(prev => {
                      if (!prev) return null;
                      const updates: Partial<Song> = { original_key: ocrSuggestion.tone };
                      if (ocrSuggestion.applyTitle && ocrSuggestion.title) updates.title = ocrSuggestion.title;
                      if (ocrSuggestion.applyArtist && ocrSuggestion.artist) updates.artist = ocrSuggestion.artist;
                      return { ...prev, ...updates };
                    });
                    setOcrSuggestion(null);
                  }}
                  className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all"
                >
                  Aplicar
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
      
      {/* Delete Confirmation Modal */}
      {songToDelete && (
        <div 
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setSongToDelete(null)}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl overflow-hidden flex flex-col p-6"
          >
            <h3 className="text-xl font-bold mb-4 text-white">Excluir Música</h3>
            <p className="text-slate-200 mb-6">
              Tem certeza que deseja excluir esta música? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-4">
              <button 
                onClick={() => setSongToDelete(null)}
                className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold transition-all"
              >
                Cancelar
              </button>
              <button 
                onClick={confirmDelete}
                className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl font-bold transition-all"
              >
                Excluir
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all",
        active 
          ? "bg-yellow-500 text-slate-950 shadow-lg shadow-yellow-500/20" 
          : "text-slate-200 hover:bg-slate-800 hover:text-zinc-200"
      )}
    >
      {icon}
      <span className="font-medium">{label}</span>
    </button>
  );
}

function SettingsScreen({ currentModel, onSave, uiScale, setUiScale, obsScale, setObsScale, customApiKey }: { currentModel: string, onSave: (model: string, key: string) => void, uiScale: number, setUiScale: (val: number) => void, obsScale: number, setObsScale: (val: number) => void, customApiKey: string }) {
  const [selectedModel, setSelectedModel] = useState(currentModel);
  const [localApiKey, setLocalApiKey] = useState(customApiKey);
  const [isTesting, setIsTesting] = useState(false);
  const [autoSaveInterval, setAutoSaveInterval] = useState(() => parseInt(localStorage.getItem("pdl_autosave_interval") || "5", 10));
  const [localUiScale, setLocalUiScale] = useState(uiScale);
  const [localObsScale, setLocalObsScale] = useState(obsScale);
  const [activeScalePopup, setActiveScalePopup] = useState<"ui" | "obs" | null>(null);

  const handleTest = async () => {
    setIsTesting(true);
    const loadingToast = toast.loading(`Testando ${selectedModel}...`);
    try {
      await gemini.testModel(selectedModel, localApiKey);
      toast.success("Modelo funcionando perfeitamente!", { id: loadingToast });
    } catch (error) {
      console.error(error);
      toast.error("Erro ao testar o modelo. Verifique o nome ou sua chave de API.", { id: loadingToast });
    } finally {
      setIsTesting(false);
    }
  };

  const handleResetSettings = () => {
    setAutoSaveInterval(5);
    setLocalUiScale(100);
    setLocalObsScale(100);
    setSelectedModel("gemini-1.5-flash");
  };

  const handleSaveSettings = () => {
    localStorage.setItem("pdl_autosave_interval", autoSaveInterval.toString());
    localStorage.setItem("pdl_ui_scale", localUiScale.toString());
    localStorage.setItem("pdl_obs_scale", localObsScale.toString());
    onSave(selectedModel, localApiKey);
    setUiScale(localUiScale);
    setObsScale(localObsScale);
    toast.success("Configurações salvas!");
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }} 
      animate={{ opacity: 1 }} 
      className="p-8 max-w-4xl mx-auto"
    >
      <div className="mb-8">
        <h2 className="text-3xl font-bold">Configurações</h2>
        <p className="text-slate-300">Ajuste as preferências do aplicativo e da Inteligência Artificial.</p>
      </div>

      <div className="space-y-8">
        <div className="bg-slate-900/50 border border-slate-800 p-8 rounded-2xl">
          <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
            <Settings className="text-yellow-500" /> Geral
          </h3>
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">
                Salvamento Automático (minutos)
              </label>
              <p className="text-xs text-slate-300 mb-3">
                Define o intervalo para salvar a setlist automaticamente. Use 0 para desativar.
              </p>
              <input 
                type="number" 
                min="0"
                max="60"
                value={autoSaveInterval}
                onChange={(e) => setAutoSaveInterval(parseInt(e.target.value) || 0)}
                className="w-full max-w-xs bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all"
              />
            </div>
            
            <div className="pt-4 border-t border-slate-800">
              <label className="block text-sm font-medium text-slate-200 mb-2">
                Tamanho da Interface no Modo Apresentação (%)
              </label>
              <p className="text-xs text-slate-300 mb-3">
                Ajusta o tamanho dos cabeçalhos, rodapé e botões na tela de apresentação (Fullscreen).
              </p>
              <div className="flex items-center gap-4 max-w-xs">
                <input 
                  type="range" 
                  min="50"
                  max="200"
                  step="5"
                  value={localUiScale}
                  onChange={(e) => setLocalUiScale(parseInt(e.target.value) || 100)}
                  className="flex-1 accent-yellow-500"
                />
                <div className="relative">
                  <span 
                    className="font-bold text-yellow-400 w-12 text-right cursor-pointer inline-block"
                    onClick={() => setActiveScalePopup(activeScalePopup === "ui" ? null : "ui")}
                  >
                    {localUiScale}%
                  </span>
                  {activeScalePopup === "ui" && (
                    <div className="absolute right-0 top-full mt-2 bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-xl flex items-center gap-3 z-10">
                      <button onClick={() => setLocalUiScale(Math.max(50, localUiScale - 5))} className="p-1.5 bg-slate-800 rounded hover:bg-slate-700"><ChevronLeft size={16}/></button>
                      <span className="font-bold w-12 text-center">{localUiScale}%</span>
                      <button onClick={() => setLocalUiScale(Math.min(200, localUiScale + 5))} className="p-1.5 bg-slate-800 rounded hover:bg-slate-700"><ChevronRight size={16}/></button>
                      <button onClick={() => setActiveScalePopup(null)} className="p-1 ml-1 text-slate-300 hover:text-white"><X size={14}/></button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800">
              <label className="block text-sm font-medium text-slate-200 mb-2">
                Tamanho das Observações e Preparação (%)
              </label>
              <p className="text-xs text-slate-300 mb-3">
                Ajusta o tamanho dos blocos de observação e preparação na tela de apresentação (Fullscreen).
              </p>
              <div className="flex items-center gap-4 max-w-xs">
                <input 
                  type="range" 
                  min="50"
                  max="200"
                  step="5"
                  value={localObsScale}
                  onChange={(e) => setLocalObsScale(parseInt(e.target.value) || 100)}
                  className="flex-1 accent-yellow-500"
                />
                <div className="relative">
                  <span 
                    className="font-bold text-yellow-400 w-12 text-right cursor-pointer inline-block"
                    onClick={() => setActiveScalePopup(activeScalePopup === "obs" ? null : "obs")}
                  >
                    {localObsScale}%
                  </span>
                  {activeScalePopup === "obs" && (
                    <div className="absolute right-0 top-full mt-2 bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-xl flex items-center gap-3 z-10">
                      <button onClick={() => setLocalObsScale(Math.max(50, localObsScale - 5))} className="p-1.5 bg-slate-800 rounded hover:bg-slate-700"><ChevronLeft size={16}/></button>
                      <span className="font-bold w-12 text-center">{localObsScale}%</span>
                      <button onClick={() => setLocalObsScale(Math.min(200, localObsScale + 5))} className="p-1.5 bg-slate-800 rounded hover:bg-slate-700"><ChevronRight size={16}/></button>
                      <button onClick={() => setActiveScalePopup(null)} className="p-1 ml-1 text-slate-300 hover:text-white"><X size={14}/></button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-slate-900/50 border border-slate-800 p-8 rounded-2xl">
          <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
            <Settings className="text-yellow-500" /> Inteligência Artificial (Gemini)
          </h3>
          
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Modelo de IA</label>
              <select 
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500"
              >
                <option value="gemini-1.5-flash">Gemini 1.5 Flash (Rápido e Eficiente)</option>
                <option value="gemini-1.5-pro">Gemini 1.5 Pro (Alta Precisão)</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash (Recomendado)</option>
                <option value="gemini-2.0-flash-lite-preview-02-05">Gemini 2.0 Flash Lite (Preview)</option>
                <option value="gemini-2.0-pro-exp-02-05">Gemini 2.0 Pro (Experimental)</option>
                <option value="gemini-2.0-flash-thinking-exp-01-21">Gemini 2.0 Thinking (Experimental)</option>
                <option value="gemini-3-flash-preview">Gemini 3.0 Flash (Preview)</option>
                <option value="gemini-3-pro-preview">Gemini 3.0 Pro (Preview)</option>
              </select>
            </div>

            <div className="bg-slate-900/50 p-6 rounded-2xl border border-slate-800 space-y-4">
              <h3 className="text-lg font-bold text-slate-100 mb-4 flex items-center gap-2">
                <Key size={20} className="text-yellow-500" />
                Chave da API (Gemini)
              </h3>
              <p className="text-sm text-slate-200 mb-4">
                Insira sua própria chave de API do Google Gemini para evitar limites de uso e travamentos. Se deixado em branco, o app usará a chave padrão.
              </p>
              <input
                type="password"
                value={localApiKey}
                onChange={(e) => setLocalApiKey(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500"
                placeholder="AIzaSy..."
              />
            </div>

            <div className="flex gap-4">
              <button 
                onClick={handleTest}
                disabled={isTesting}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
              >
                {isTesting ? <RefreshCw className="animate-spin" size={18} /> : <Check size={18} />}
                Testar Modelo
              </button>
            </div>
          </div>
        </div>

        <div className="flex gap-4 pt-4">
          <button 
            onClick={handleResetSettings}
            className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold transition-all"
          >
            Restaurar Padrões
          </button>
          <button 
            onClick={handleSaveSettings}
            className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all"
          >
            Salvar Configurações
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function BlockBankScreen({ savedSubBlocks, songs, onRefresh, activeGroupId }: { 
  savedSubBlocks: SavedSubBlock[], 
  songs: Song[],
  onRefresh: () => void,
  activeGroupId: string | null
}) {
  const can = usePermissions();
  const [isEditing, setIsEditing] = useState(false);
  const [editingSubBlock, setEditingSubBlock] = useState<Partial<SavedSubBlock> | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSongPickerOpen, setIsSongPickerOpen] = useState(false);
  const [subBlockToDelete, setSubBlockToDelete] = useState<string | null>(null);

  const handleCreate = () => {
    setEditingSubBlock({
      nome: "",
      musicas: [],
      totalMusicas: 0,
      duracaoTotal: "00:00"
    });
    setIsEditing(true);
  };

  const handleEdit = (subBlock: SavedSubBlock) => {
    setEditingSubBlock({ ...subBlock });
    setIsEditing(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteSavedSubBlock(id);
      toast.success("Sub-Bloco excluído");
      onRefresh();
    } catch (error) {
      toast.error("Erro ao excluir sub-bloco");
    }
  };

  const calculateDuration = (musicas: any[]) => {
    let totalSeconds = 0;
    musicas.forEach(m => {
      const [min, sec] = (m.duracao || "00:00").split(':').map(Number);
      totalSeconds += (min * 60) + (sec || 0);
    });
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleAddSong = (song: Song) => {
    if (!editingSubBlock || !editingSubBlock.musicas) return;
    const newSong = {
      musicaId: song.id,
      titulo: song.title,
      artista: song.artist,
      tom: song.original_key,
      bpm: parseInt(song.bpm || "0"),
      duracao: song.duration || "00:00"
    };
    const musicas = [...editingSubBlock.musicas, newSong];
    setEditingSubBlock({
      ...editingSubBlock,
      musicas,
      totalMusicas: musicas.length,
      duracaoTotal: calculateDuration(musicas)
    });
    setIsSongPickerOpen(false);
  };

  const reorderMusicas = (musicas: any[]) => {
    setEditingSubBlock(prev => prev ? {
      ...prev,
      musicas,
      duracaoTotal: calculateDuration(musicas)
    } : null);
  };

  const handleSave = async () => {
    if (!editingSubBlock || !editingSubBlock.musicas) return;
    setIsSaving(true);
    try {
      await api.saveSavedSubBlock(editingSubBlock as SavedSubBlock, activeGroupId || undefined);
      toast.success(editingSubBlock.id ? "Sub-Bloco atualizado!" : "Sub-Bloco salvo no banco!");
      setIsEditing(false);
      onRefresh();
    } catch (error) {
      toast.error("Erro ao salvar sub-bloco");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-6xl mx-auto p-4 sm:p-8"
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-12">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <LayoutGrid className="text-yellow-500" /> Banco de Sub-Blocos
          </h2>
          <p className="text-slate-400 mt-1">Gerencie seus sub-blocos de músicas reutilizáveis.</p>
        </div>
        <button 
          onClick={handleCreate}
          className="w-full sm:w-auto px-6 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/20"
        >
          <Plus size={20} /> Novo Sub-Bloco
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {savedSubBlocks.length === 0 ? (
          <div className="col-span-full py-20 text-center bg-slate-900/50 border border-slate-800 rounded-3xl">
            <LayoutGrid size={48} className="mx-auto text-slate-700 mb-4" />
            <p className="text-slate-400 italic">Nenhum sub-bloco salvo no banco.</p>
          </div>
        ) : (
          savedSubBlocks.map(subBlock => (
            <motion.div 
              key={subBlock.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-slate-900/50 border border-slate-800 p-6 rounded-2xl flex flex-col group hover:border-yellow-500/30 transition-all hover:bg-slate-900"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-lg text-slate-100 truncate group-hover:text-yellow-400 transition-colors">
                    {subBlock.nome || "Sub-Bloco sem nome"}
                  </h4>
                  <p className="text-xs text-slate-400 flex items-center gap-2 mt-1">
                    <Music size={12} /> {subBlock.totalMusicas} músicas • <Clock size={12} /> {subBlock.duracaoTotal}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button 
                    onClick={() => handleEdit(subBlock)}
                    className="p-2 text-slate-400 hover:text-yellow-500 hover:bg-slate-800 rounded-lg transition-all"
                  >
                    <Edit2 size={18} />
                  </button>
                  <button 
                    onClick={() => setSubBlockToDelete(subBlock.id)}
                    className="p-2 text-slate-400 hover:text-red-500 hover:bg-slate-800 rounded-lg transition-all"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>

              <div className="space-y-1 mb-4 flex-1">
                {subBlock.musicas.slice(0, 3).map((m, idx) => (
                  <p key={idx} className="text-xs text-slate-500 truncate">• {m.titulo}</p>
                ))}
                {subBlock.musicas.length > 3 && (
                  <p className="text-[10px] text-slate-600 font-bold uppercase tracking-wider mt-1">
                    + {subBlock.musicas.length - 3} músicas
                  </p>
                )}
              </div>
            </motion.div>
          ))
        )}
      </div>

      {subBlockToDelete && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setSubBlockToDelete(null)}>
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 p-8 rounded-3xl max-w-sm w-full">
            <h3 className="text-xl font-bold mb-4 text-white">Excluir Sub-Bloco</h3>
            <p className="text-slate-300 mb-8 leading-relaxed">Tem certeza que deseja excluir este sub-bloco do seu banco? Esta ação não pode ser desfeita.</p>
            <div className="flex gap-4">
              <button 
                onClick={() => setSubBlockToDelete(null)}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all"
              >
                Cancelar
              </button>
              <button 
                onClick={() => { if (subBlockToDelete) handleDelete(subBlockToDelete); setSubBlockToDelete(null); }}
                className="flex-1 py-3 bg-red-500 hover:bg-red-600 text-white rounded-2xl font-bold transition-all"
              >
                Excluir
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {isEditing && editingSubBlock && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-auto py-12" onClick={() => setIsEditing(false)}>
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={e => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-3xl overflow-hidden flex flex-col"
          >
            <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
              <h3 className="text-xl font-bold text-yellow-500 flex items-center gap-2">
                {editingSubBlock.id ? <Edit2 size={20} /> : <Plus size={20} />}
                {editingSubBlock.id ? "Editar Sub-Bloco" : "Novo Sub-Bloco Salvo"}
              </h3>
              <button onClick={() => setIsEditing(false)} className="p-2 hover:bg-slate-800 rounded-lg text-slate-500"><X size={20} /></button>
            </div>

            <div className="p-8 space-y-8 max-h-[70vh] overflow-auto custom-scrollbar">
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Nome do Sub-Bloco (Opcional)</label>
                <input 
                  type="text" 
                  value={editingSubBlock.nome || ""}
                  onChange={e => setEditingSubBlock({ ...editingSubBlock, nome: e.target.value })}
                  placeholder="Ex: Bloco Romântico, Hits 2000..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all text-white font-medium"
                />
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Músicas ({editingSubBlock.musicas?.length || 0})</label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-yellow-500/80 bg-yellow-500/5 px-2 py-1 rounded border border-yellow-500/10">
                      Total: {editingSubBlock.duracaoTotal}
                    </span>
                    <button 
                      type="button"
                      onClick={() => setIsSongPickerOpen(true)}
                      className="p-1.5 bg-slate-800 hover:bg-slate-700 text-yellow-500 rounded-lg flex items-center gap-2 transition-all text-xs font-bold"
                    >
                      <Plus size={14} /> Adicionar
                    </button>
                  </div>
                </div>

                <div className="space-y-2 min-h-[100px] bg-slate-800/30 rounded-2xl p-2 border border-slate-700/50">
                  <DndContext 
                    collisionDetection={closestCenter} 
                    onDragEnd={(e) => {
                      const { active, over } = e;
                      if (active.id !== over?.id && editingSubBlock.musicas) {
                        const oldIndex = editingSubBlock.musicas.findIndex((_, idx) => `song-${idx}` === active.id);
                        const newIndex = editingSubBlock.musicas.findIndex((_, idx) => `song-${idx}` === over?.id);
                        reorderMusicas(arrayMove(editingSubBlock.musicas, oldIndex, newIndex));
                      }
                    }}
                  >
                    <SortableContext items={(editingSubBlock.musicas || []).map((_, idx) => `song-${idx}`)} strategy={verticalListSortingStrategy}>
                      {(editingSubBlock.musicas || []).map((m, idx) => (
                        <SortableSavedSongItem 
                          key={`song-${idx}`}
                          id={`song-${idx}`}
                          song={m} 
                          onRemove={() => {
                            const musicas = editingSubBlock.musicas?.filter((_, i) => i !== idx) || [];
                            setEditingSubBlock({ ...editingSubBlock, musicas, totalMusicas: musicas.length, duracaoTotal: calculateDuration(musicas) });
                          }}
                        />
                      ))}
                    </SortableContext>
                  </DndContext>
                  {(editingSubBlock.musicas?.length || 0) === 0 && (
                    <div className="py-12 text-center">
                      <p className="text-slate-500 text-sm italic">O sub-bloco está vazio.</p>
                      <button onClick={() => setIsSongPickerOpen(true)} className="mt-2 text-yellow-500 text-xs font-bold hover:underline">Adicionar músicas agora</button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-900 border-t border-slate-800 flex gap-4">
              <button 
                onClick={() => setIsEditing(false)}
                className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300"
              >
                Cancelar
              </button>
              <button 
                onClick={handleSave}
                disabled={isSaving}
                className="flex-1 py-4 bg-yellow-500 hover:bg-yellow-400 disabled:opacity-50 text-slate-950 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/20"
              >
                {isSaving ? <RefreshCw className="animate-spin" size={20} /> : <Save size={20} />}
                {editingSubBlock.id ? "Atualizar no Banco" : "Salvar no Banco"}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {isSongPickerOpen && (
        <SongSelectionModal 
          songs={songs}
          onClose={() => setIsSongPickerOpen(false)}
          onSelect={handleAddSong}
        />
      )}
    </motion.div>
  );
}

function SortableSavedSongItem({ id, song, onRemove }: { id: string, song: any, onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 20 : 1 };

  return (
    <div 
      ref={setNodeRef} 
      style={style}
      className={cn(
        "bg-slate-800/80 border border-slate-700 p-3 rounded-xl flex items-center gap-3 group transition-all",
        isDragging && "opacity-50 scale-95"
      )}
    >
      <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-400 p-1">
        <GripVertical size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-slate-100 truncate">{song.titulo}</p>
        <p className="text-[10px] text-slate-500 uppercase tracking-wider">{song.artista || "Autor desconhecido"} • {song.tom} • {song.duracao}</p>
      </div>
      <button 
        onClick={onRemove}
        className="p-2 text-slate-500 hover:text-red-500 hover:bg-slate-700 rounded-lg transition-all"
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}

function SongSelectionModal({ songs, onClose, onSelect }: { songs: Song[], onClose: () => void, onSelect: (song: Song) => void }) {
  const can = usePermissions();
  const [search, setSearch] = useState("");
  const filtered = songs.filter(s => s.title.toLowerCase().includes(search.toLowerCase()) || s.artist.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={e => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl overflow-hidden flex flex-col h-[70vh]"
      >
        <div className="p-6 border-b border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">Adicionar Música</h3>
            <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-500"><X size={20} /></button>
          </div>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
            <input 
              autoFocus
              type="text" 
              placeholder="Buscar música ou artista..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-2xl pl-12 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500"
            />
          </div>
        </div>
        <div className="flex-1 overflow-auto p-2 custom-scrollbar">
          {filtered.length === 0 ? (
             <div className="py-20 text-center text-slate-500 italic">Nenhuma música encontrada.</div>
          ) : (
            filtered.map(s => (
              <button 
                key={s.id}
                onClick={() => onSelect(s)}
                className="w-full flex items-center justify-between p-4 hover:bg-slate-800 rounded-2xl transition-all border border-transparent hover:border-slate-700 text-left group"
              >
                <div>
                  <p className="font-bold text-slate-100 group-hover:text-yellow-400 transition-colors">{s.title}</p>
                  <p className="text-xs text-slate-500 mt-1">{s.artist} • {s.original_key}</p>
                </div>
                <Plus size={18} className="text-slate-600 group-hover:text-yellow-500" />
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}

function SaveSubBlockAsModal({ initialName, onSave, onClose }: { initialName?: string, onSave: (name: string) => void, onClose: () => void }) {
  const can = usePermissions();
  const [name, setName] = useState(initialName || "");
  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 p-8 rounded-3xl max-w-sm w-full space-y-6">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <LayoutGrid className="text-yellow-500" /> Salvar como no Banco
        </h3>
        <div className="space-y-1">
          <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Nome do Sub-Bloco (Opcional)</label>
          <input 
            autoFocus
            type="text" 
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Ex: Sub-Bloco de Natal"
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-yellow-500"
          />
        </div>
        <div className="flex gap-4">
          <button onClick={onClose} className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300">Cancelar</button>
          <button onClick={() => onSave(name)} className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-2xl font-bold transition-all">Salvar</button>
        </div>
      </motion.div>
    </div>
  );
}

function SavedSubBlockSelectionModal({ savedSubBlocks, onClose, onSelect }: { savedSubBlocks: SavedSubBlock[], onClose: () => void, onSelect: (subBlock: SavedSubBlock) => void }) {
  const can = usePermissions();
  const [search, setSearch] = useState("");
  const filtered = savedSubBlocks.filter(b => (b.nome || "Sub-Bloco sem nome").toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={e => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl overflow-hidden flex flex-col h-[70vh]"
      >
        <div className="p-6 border-b border-slate-800 bg-slate-900/50">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-bold flex items-center gap-2 text-yellow-500"><LayoutGrid size={24} /> Banco de Sub-Blocos</h3>
            <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-500"><X size={20} /></button>
          </div>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
            <input 
              autoFocus
              type="text" 
              placeholder="Buscar sub-bloco..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-2xl pl-12 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500"
            />
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4 space-y-3 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="py-20 text-center text-slate-500 italic">Nenhum sub-bloco encontrado.</div>
          ) : (
            filtered.map(b => (
              <button 
                key={b.id}
                onClick={() => onSelect(b)}
                className="w-full text-left p-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-yellow-500/50 rounded-2xl transition-all group"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold text-slate-100 group-hover:text-yellow-400 transition-colors uppercase tracking-wide text-xs">{b.nome || "Sub-Bloco sem nome"}</p>
                    <p className="text-[10px] text-slate-400 font-mono mt-1">{b.totalMusicas} músicas • {b.duracaoTotal} total</p>
                  </div>
                  <ChevronRight size={18} className="text-slate-600 group-hover:text-yellow-500 group-hover:translate-x-1 transition-all" />
                </div>
                <div className="mt-2 flex flex-wrap gap-1 max-h-12 overflow-hidden">
                  {b.musicas.map((m, idx) => (
                    <span key={idx} className="text-[9px] bg-slate-900 px-1.5 py-0.5 rounded text-slate-500 border border-slate-800">{m.titulo}</span>
                  ))}
                </div>
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}

