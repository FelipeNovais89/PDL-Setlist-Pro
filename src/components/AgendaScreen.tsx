/// <reference types="@types/google.maps" />
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays, 
  eachDayOfInterval,
  parseISO
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { 
  ChevronLeft, 
  ChevronRight, 
  Calendar as CalendarIcon, 
  Plus, 
  Clock, 
  MapPin, 
  Music, 
  Users, 
  X,
  Save,
  Trash2,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Setlist, Ensaio, AgendaEvent } from '../types';
import { api } from '../services/api';
import { cn } from '../lib/utils';
import toast from 'react-hot-toast';

interface AgendaScreenProps {
  setlists: Setlist[];
  activeGroupId: string;
  onCreateSetlist: (name: string, date: string, location?: string, startTime?: string, endTime?: string, venueName?: string) => void;
  onLoadSetlist: (setlist: Setlist) => void;
  isAdmin: boolean;
  onRefresh: () => void;
}

export const AgendaScreen: React.FC<AgendaScreenProps> = ({ 
  setlists, 
  activeGroupId, 
  onCreateSetlist, 
  onLoadSetlist,
  isAdmin,
  onRefresh
}) => {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [ensaios, setEnsaios] = useState<Ensaio[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'ensaio' | 'setlist' | null>(null);
  const [editingEvent, setEditingEvent] = useState<AgendaEvent | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    title: '',
    location: '',
    venueName: '',
    startTime: '',
    endTime: '',
    description: '',
    date: ''
  });

  const locationInputRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  useEffect(() => {
    if (isModalOpen && locationInputRef.current) {
      // Small delay to ensure the modal animation or rendering is stable
      const timer = setTimeout(() => {
        if (!locationInputRef.current || autocompleteRef.current) return;
        
        autocompleteRef.current = new google.maps.places.Autocomplete(locationInputRef.current, {
          types: ['establishment', 'geocode'],
        });

        autocompleteRef.current.addListener('place_changed', () => {
          const place = autocompleteRef.current?.getPlace();
          if (place) {
            setFormData(prev => ({ 
              ...prev, 
              location: place.formatted_address || prev.location,
              venueName: place.name || prev.venueName
            }));
          }
        });
      }, 300);

      return () => {
        clearTimeout(timer);
        if (autocompleteRef.current) {
          google.maps.event.clearInstanceListeners(autocompleteRef.current);
          autocompleteRef.current = null;
        }
      };
    }
  }, [isModalOpen]);

  const loadEnsaios = async () => {
    setLoading(true);
    try {
      const data = await api.getEnsaios(activeGroupId);
      setEnsaios(data);
    } catch (error) {
      console.error("Erro ao carregar ensaios:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEnsaios();
  }, [activeGroupId]);

  const allEvents = useMemo(() => {
    const events: AgendaEvent[] = [];
    setlists.forEach(s => {
      if (s && s.id) events.push({ type: 'setlist', data: s });
    });
    ensaios.forEach(e => {
      if (e && e.id) events.push({ type: 'ensaio', data: e });
    });
    return events;
  }, [setlists, ensaios]);

  const days = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentMonth]);

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));

  const getEventsForDay = (day: Date) => {
    return allEvents.filter(event => {
      const eventDate = parseISO(event.data.date);
      return isSameDay(day, eventDate);
    });
  };

  const handleDayClick = (day: Date) => {
    setSelectedDay(day);
  };

  const openAddModal = (type: 'ensaio' | 'setlist', day?: Date) => {
    setModalType(type);
    setEditingEvent(null);
    const dateStr = day ? format(day, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
    setFormData({
      title: '',
      location: '',
      venueName: '',
      startTime: '',
      endTime: '',
      description: '',
      date: dateStr
    });
    setIsModalOpen(true);
  };

  const openEditModal = (event: AgendaEvent) => {
    setEditingEvent(event);
    setModalType(event.type);
    setFormData({
      title: event.type === 'ensaio' ? event.data.title : event.data.name,
      location: event.data.location || '',
      venueName: event.data.venueName || '',
      startTime: event.data.startTime || '',
      endTime: event.data.endTime || '',
      description: event.type === 'ensaio' ? (event.data.description || '') : '',
      date: event.data.date
    });
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!formData.title || !formData.date) {
      toast.error("Preencha o título e a data");
      return;
    }

    try {
      if (modalType === 'ensaio') {
        const data: Partial<Ensaio> = {
          title: formData.title,
          location: formData.location,
          venueName: formData.venueName,
          startTime: formData.startTime,
          endTime: formData.endTime,
          description: formData.description,
          date: formData.date
        };

        if (editingEvent && editingEvent.type === 'ensaio') {
          await api.updateEnsaio(activeGroupId, editingEvent.data.id, data);
          toast.success("Ensaio atualizado!");
        } else {
          await api.createEnsaio(activeGroupId, data);
          toast.success("Ensaio criado!");
        }
        loadEnsaios();
      } else if (modalType === 'setlist') {
        if (editingEvent && editingEvent.type === 'setlist') {
          const data: Partial<Setlist> = {
            name: formData.title,
            location: formData.location,
            venueName: formData.venueName,
            startTime: formData.startTime,
            endTime: formData.endTime,
            date: formData.date
          };
          await api.updateSetlist(editingEvent.data.id, data, activeGroupId);
          toast.success("Show atualizado!");
          onRefresh();
        } else {
          onCreateSetlist(formData.title, formData.date, formData.location, formData.startTime, formData.endTime, formData.venueName);
        }
      }
      setIsModalOpen(false);
    } catch (error) {
      toast.error("Erro ao salvar evento");
    }
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    if (!confirm("Tem certeza que deseja excluir este evento?")) return;

    try {
      if (editingEvent.type === 'ensaio') {
        await api.deleteEnsaio(activeGroupId, editingEvent.data.id);
        toast.success("Ensaio excluído!");
        loadEnsaios();
      } else {
        await api.deleteSetlist(editingEvent.data.id, activeGroupId);
        toast.success("Setlist excluída!");
        onRefresh();
      }
      setIsModalOpen(false);
    } catch (error) {
      toast.error("Erro ao excluir evento");
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#020617] p-4 lg:p-8">
      <div className="max-w-6xl mx-auto w-full flex-1 flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-yellow-500/10 rounded-2xl border border-yellow-500/20">
              <CalendarIcon className="text-yellow-500" size={24} />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Agenda do Grupo</h1>
              <p className="text-zinc-500 text-sm">Gerencie shows, ensaios e compromissos</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button 
              onClick={() => openAddModal('ensaio', selectedDay || undefined)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition-all flex items-center gap-2"
            >
              <Users size={16} /> + Ensaio
            </button>
            <button 
              onClick={() => openAddModal('setlist', selectedDay || undefined)}
              className="px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl text-sm font-bold transition-all flex items-center gap-2"
            >
              <Music size={16} /> + Show
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 flex-1 min-h-0">
          {/* Calendar Section */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl overflow-hidden flex flex-col">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-xl font-bold capitalize">
                  {format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
                </h2>
                <div className="flex gap-2">
                  <button onClick={prevMonth} className="p-2 hover:bg-slate-800 rounded-lg transition-colors">
                    <ChevronLeft size={20} />
                  </button>
                  <button onClick={() => setCurrentMonth(new Date())} className="px-3 py-1 text-xs font-bold bg-slate-800 hover:bg-slate-700 rounded-lg transition-all">
                    Hoje
                  </button>
                  <button onClick={nextMonth} className="p-2 hover:bg-slate-800 rounded-lg transition-colors">
                    <ChevronRight size={20} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-px mb-2">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => (
                  <div key={d} className="text-center py-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 flex-1">
                {days.map((day, i) => {
                  const dayEvents = getEventsForDay(day);
                  const isCurrentMonth = isSameMonth(day, currentMonth);
                  const isToday = isSameDay(day, new Date());
                  const isSelected = selectedDay && isSameDay(day, selectedDay);

                  return (
                    <button
                      key={i}
                      onClick={() => handleDayClick(day)}
                      className={cn(
                        "relative min-h-[80px] lg:min-h-[100px] p-2 rounded-2xl border transition-all flex flex-col items-start gap-1 text-left group",
                        isCurrentMonth ? "bg-slate-800/30 border-slate-800" : "bg-transparent border-transparent opacity-20",
                        isToday && "bg-yellow-500/5 border-yellow-500/30 ring-1 ring-yellow-500/20",
                        isSelected && "ring-2 ring-yellow-500 bg-slate-800/60"
                      )}
                    >
                      <span className={cn(
                        "text-xs font-bold px-2 py-0.5 rounded-full transition-colors",
                        isToday ? "bg-yellow-500 text-slate-950" : (isSelected ? "text-yellow-500" : "text-zinc-400 group-hover:text-zinc-100")
                      )}>
                        {format(day, 'd')}
                      </span>
                      
                      <div className="w-full flex flex-col gap-1 mt-1 overflow-hidden">
                        {dayEvents.slice(0, 3).map((event, idx) => (
                          <div 
                            key={idx}
                            className={cn(
                              "text-[9px] px-1.5 py-0.5 rounded truncate font-medium",
                              event.type === 'setlist' ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/20" : "bg-blue-500/20 text-blue-400 border border-blue-500/20"
                            )}
                          >
                            {event.type === 'setlist' ? event.data.name : event.data.title}
                          </div>
                        ))}
                        {dayEvents.length > 3 && (
                          <div className="text-[8px] text-zinc-500 pl-1 font-bold">
                            + {dayEvents.length - 3} mais
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Details Section */}
          <div className="flex flex-col gap-4 min-h-0">
            <h3 className="font-bold text-zinc-400 uppercase tracking-widest text-xs flex items-center gap-2 px-2">
              <Clock size={14} /> Detalhes do Dia
            </h3>
            
            <div className="flex-1 bg-slate-900/50 border border-slate-800 rounded-3xl p-6 overflow-y-auto custom-scrollbar shadow-inner">
              {selectedDay ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
                    <h4 className="font-bold text-lg text-white">
                      {format(selectedDay, "dd 'de' MMMM", { locale: ptBR })}
                    </h4>
                    <span className="text-xs text-zinc-500">
                      {getEventsForDay(selectedDay).length} eventos
                    </span>
                  </div>

                  {getEventsForDay(selectedDay).length === 0 ? (
                    <div className="py-12 flex flex-col items-center justify-center text-center group">
                      <div className="w-16 h-16 bg-slate-800/50 rounded-3xl flex items-center justify-center mb-4 text-zinc-600 transition-transform group-hover:scale-110">
                        <Plus size={32} />
                      </div>
                      <p className="text-sm text-zinc-500 mb-6">Nenhum evento para este dia</p>
                      <div className="flex flex-col w-full gap-2">
                        <button 
                          onClick={() => openAddModal('ensaio', selectedDay)}
                          className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-bold transition-all border border-slate-700"
                        >
                          Novo Ensaio
                        </button>
                        <button 
                          onClick={() => openAddModal('setlist', selectedDay)}
                          className="w-full py-3 bg-yellow-500/10 text-yellow-500 hover:bg-yellow-500/20 rounded-xl text-xs font-bold transition-all border border-yellow-500/20"
                        >
                          Novo Show
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {getEventsForDay(selectedDay).map((event, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          className={cn(
                            "p-4 rounded-2xl border transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]",
                            event.type === 'setlist' ? "bg-yellow-500/5 border-yellow-500/20" : "bg-blue-500/5 border-blue-500/20"
                          )}
                          onClick={() => openEditModal(event)}
                        >
                          <div className="flex justify-between items-start mb-2">
                            <span className={cn(
                              "text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full flex items-center gap-1",
                              event.type === 'setlist' ? "bg-yellow-500/20 text-yellow-500" : "bg-blue-500/20 text-blue-400"
                            )}>
                              {event.type === 'setlist' ? <Music size={10} /> : <Users size={10} />}
                              {event.type === 'setlist' ? 'SHOW' : 'ENSAIO'}
                            </span>
                            <div className="flex items-center gap-1 text-[10px] text-zinc-500 font-bold bg-slate-800/50 px-2 py-0.5 rounded">
                              <Clock size={10} />
                              {event.data.startTime || '--:--'}
                            </div>
                          </div>
                          
                          <h5 className="font-bold text-zinc-100 mb-1 truncate">
                            {event.type === 'setlist' ? event.data.name : event.data.title}
                          </h5>
                          
                          <div className="space-y-2">
                            {event.data.venueName && (
                              <div className="flex items-center gap-2 text-[10px] text-yellow-500 font-bold">
                                <MapPin size={12} className="shrink-0" />
                                <span className="truncate">{event.data.venueName}</span>
                              </div>
                            )}
                            {event.data.location && (
                              <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                {!event.data.venueName && <MapPin size={12} className="shrink-0" />}
                                <span className="truncate">{event.data.location}</span>
                              </div>
                            )}
                            {event.type === 'ensaio' && event.data.description && (
                              <div className="text-[10px] text-zinc-500 line-clamp-2 italic bg-slate-950/20 p-2 rounded-lg">
                                {event.data.description}
                              </div>
                            )}
                            {event.type === 'setlist' && (
                              <div className="flex items-center gap-3 pt-2">
                                <button 
                                  onClick={(e) => { e.stopPropagation(); onLoadSetlist(event.data); }}
                                  className="text-[10px] font-bold text-yellow-500 hover:underline flex items-center gap-1"
                                >
                                  Abrir no Editor
                                </button>
                                <span className="text-[10px] text-zinc-600 font-medium">• {event.data.song_ids?.length || 0} músicas</span>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      ))}
                      <div className="flex gap-2 pt-4 mt-4 border-t border-slate-800">
                        <button 
                          onClick={() => openAddModal('ensaio', selectedDay)}
                          className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-xl text-[10px] font-bold transition-all border border-slate-700"
                        >
                          + NOVO ENSAIO
                        </button>
                        <button 
                          onClick={() => openAddModal('setlist', selectedDay)}
                          className="flex-1 py-3 bg-yellow-500/10 text-yellow-500 hover:bg-yellow-500/20 rounded-xl text-[10px] font-bold transition-all border border-yellow-500/20"
                        >
                          + NOVO SHOW
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center opacity-40">
                  <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mb-4">
                    <CalendarIcon size={32} />
                  </div>
                  <p className="text-zinc-500 text-sm">Selecione um dia para ver os detalhes</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md" onClick={() => setIsModalOpen(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl overflow-hidden flex flex-col shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-6 border-b border-slate-800 flex justify-between items-center bg-slate-950/50">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "p-2 rounded-xl",
                    modalType === 'setlist' ? "bg-yellow-500/10 text-yellow-500" : "bg-blue-500/10 text-blue-500"
                  )}>
                    {modalType === 'setlist' ? <Music size={20} /> : <Users size={20} />}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold">
                      {editingEvent ? 'Editar' : 'Novo'} {modalType === 'setlist' ? 'Show' : 'Ensaio'}
                    </h3>
                  </div>
                </div>
                <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-800 rounded-xl transition-colors text-zinc-500 hover:text-white">
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 space-y-5 overflow-y-auto max-h-[70vh] custom-scrollbar">
                {/* Title */}
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Título / Nome</label>
                  <input 
                    type="text" 
                    placeholder={modalType === 'setlist' ? "Show no Clube X" : "Ensaio Geral"}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                    value={formData.title}
                    onChange={e => setFormData(p => ({ ...p, title: e.target.value }))}
                  />
                </div>

                {/* Date */}
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Data</label>
                  <input 
                    type="date" 
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                    value={formData.date}
                    onChange={e => setFormData(p => ({ ...p, date: e.target.value }))}
                  />
                </div>

                {/* Times */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Hora Início</label>
                    <input 
                      type="time" 
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                      value={formData.startTime}
                      onChange={e => setFormData(p => ({ ...p, startTime: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Hora Fim</label>
                    <input 
                      type="time" 
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                      value={formData.endTime}
                      onChange={e => setFormData(p => ({ ...p, endTime: e.target.value }))}
                    />
                  </div>
                </div>

                {/* Location */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Estabelecimento / Nome do Local</label>
                    <input 
                      type="text" 
                      placeholder="Ex: Bar do Juarez, Clube Atlético..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                      value={formData.venueName}
                      onChange={e => setFormData(p => ({ ...p, venueName: e.target.value }))}
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Endereço (ou buscar no Maps)</label>
                    <div className="relative">
                      <MapPin size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
                      <input 
                        ref={locationInputRef}
                        type="text" 
                        placeholder="Busque o endereço ou nome do local..."
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-12 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium"
                        value={formData.location}
                        onChange={e => setFormData(p => ({ ...p, location: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                {/* Description (Only for Rehearsals) */}
                {modalType === 'ensaio' && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-1">Observações do Ensaio</label>
                    <textarea 
                      placeholder="Focar em intros e finais, repassar música X..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all min-h-[100px] resize-none font-medium"
                      value={formData.description}
                      onChange={e => setFormData(p => ({ ...p, description: e.target.value }))}
                    />
                  </div>
                )}

                {modalType === 'setlist' && !editingEvent && (
                  <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-2xl flex gap-3">
                    <AlertCircle size={18} className="text-yellow-500 shrink-0 mt-0.5" />
                    <p className="text-[10px] text-yellow-600/80 font-bold leading-relaxed">
                      Ao criar um novo Show, você será redirecionado para o Editor para adicionar as músicas.
                    </p>
                  </div>
                )}
              </div>

              <div className="p-6 bg-slate-950/50 border-t border-slate-800 flex gap-3">
                {editingEvent && isAdmin && (
                  <button 
                    onClick={handleDelete}
                    className="p-3 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-xl transition-all border border-red-500/20"
                    title="Excluir"
                  >
                    <Trash2 size={20} />
                  </button>
                )}
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition-all border border-slate-700 active:scale-95"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSave}
                  className="flex-[2] py-3 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl text-sm font-bold transition-all shadow-lg shadow-yellow-500/10 active:scale-95 flex items-center justify-center gap-2"
                >
                  <Save size={18} />
                  {editingEvent ? 'Salvar Alterações' : 'Criar Evento'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
