import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, Search, Filter, Plus, ChevronRight, Check, X, Camera, Palette, 
  LayoutGrid, List, UserPlus, Info, Save, LogOut, Clock
} from 'lucide-react';
import { Grupo, Membro, Solicitacao } from '../types';
import { api } from '../services/api';
import { auth } from '../services/firebase';
import { cn, getInitials } from '../lib/utils';
import { toast } from 'react-hot-toast';
import { GroupModal } from './GroupModal';

const ESTILOS_MUSICAIS = ["Pagode", "Samba", "Forró", "Axé", "MPB", "Sertanejo", "Funk", "Rock", "Pop", "Gospel", "Outros"];

interface GroupSelectionScreenProps {
  onSelectGroup: (group: Grupo) => void;
  onLogout: () => void;
  meusGruposProp?: Grupo[];
}

export function GroupSelectionScreen({ onSelectGroup, onLogout, meusGruposProp }: GroupSelectionScreenProps) {
  const [meusGrupos, setMeusGrupos] = useState<Grupo[]>(meusGruposProp || []);
  const [todosGrupos, setTodosGrupos] = useState<Grupo[]>([]);
  const [minhasSolicitacoes, setMinhasSolicitacoes] = useState<Solicitacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState("Todos");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [requestPopup, setRequestPopup] = useState<Grupo | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    if (meusGruposProp) {
      setMeusGrupos(meusGruposProp);
    }
  }, [meusGruposProp]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    try {
      const [all, userGroups, solicitudes] = await Promise.all([
        api.getGrupos(),
        meusGruposProp ? Promise.resolve(meusGruposProp) : api.getUserGrupos(auth.currentUser.uid),
        api.getMySolicitacoes(auth.currentUser.uid)
      ]);
      setTodosGrupos(all);
      setMeusGrupos(userGroups);
      setMinhasSolicitacoes(solicitudes);
    } catch (error) {
      toast.error("Erro ao carregar grupos");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccess = async () => {
    if (!requestPopup || !auth.currentUser) return;
    setIsRequesting(true);
    try {
      await api.requestAccess(requestPopup.id, requestPopup.nome);
      toast.success("Solicitação enviada! Aguarde a aprovação do administrador.");
      setRequestPopup(null);
      // Update local state for immediate feedback
      loadData();
    } catch (error) {
      toast.error("Erro ao solicitar acesso");
    } finally {
      setIsRequesting(false);
    }
  };

  const filteredGroups = todosGrupos.filter(g => {
    const matchesSearch = g.nome.toLowerCase().includes(search.toLowerCase());
    const matchesStyle = styleFilter === "Todos" || g.estilos.includes(styleFilter);
    return matchesSearch && matchesStyle;
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <motion.div 
          animate={{ rotate: 360 }} 
          transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
        >
          <Users size={48} className="text-yellow-500 opacity-20" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 pb-40">
      <div className="max-w-5xl mx-auto py-8">
        <div className="mb-12">
          <h1 className="text-4xl font-black tracking-tighter flex items-center gap-3">
            <Users className="text-yellow-500" size={32} /> MEUS GRUPOS
          </h1>
          <p className="text-slate-500 mt-1">Selecione um grupo para começar a trabalhar.</p>
        </div>

        {meusGrupos.length > 0 && (
          <section className="mb-12">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-4 sm:gap-6">
              {meusGrupos.map(grupo => (
                <motion.button
                  key={grupo.id}
                  whileHover={{ y: -5 }}
                  onClick={() => onSelectGroup(grupo)}
                  className="bg-slate-900/50 border border-slate-800 p-4 sm:p-8 rounded-3xl flex flex-col items-center group hover:border-yellow-500/30 transition-all hover:bg-slate-900 shadow-xl"
                >
                  <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl sm:rounded-3xl bg-slate-800 flex items-center justify-center mb-3 sm:mb-4 overflow-hidden border-2 border-slate-700 group-hover:border-yellow-500/50 transition-all shadow-inner">
                    {grupo.logoUrl ? (
                      <img src={grupo.logoUrl} alt={grupo.nome} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xl sm:text-3xl font-black text-slate-600 group-hover:text-yellow-500 transition-colors">
                        {getInitials(grupo.nome)}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-xl font-bold group-hover:text-yellow-500 transition-colors text-center line-clamp-1">{grupo.nome}</h3>
                  <div className="mt-1 sm:mt-2 hidden sm:flex gap-1 flex-wrap justify-center">
                    {grupo.estilos.slice(0, 2).map(s => (
                      <span key={s} className="text-[10px] uppercase font-bold text-slate-500 bg-slate-800 px-2 py-0.5 rounded-full">{s}</span>
                    ))}
                  </div>
                </motion.button>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-8">
            <h2 className="text-2xl font-black tracking-tight flex items-center gap-2">
              <LayoutGrid size={24} className="text-slate-500" /> TODOS OS GRUPOS
            </h2>
            
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
              <div className="relative w-full sm:w-64">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                <input 
                  type="text" 
                  placeholder="Buscar grupo..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 h-12 pl-12 pr-4 rounded-2xl focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-transparent text-sm"
                />
              </div>
              <div className="relative w-full sm:w-auto">
                <Filter size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <select 
                  value={styleFilter}
                  onChange={e => setStyleFilter(e.target.value)}
                  className="w-full sm:w-auto bg-slate-900 border border-slate-800 h-12 pl-12 pr-10 rounded-2xl appearance-none focus:outline-none focus:ring-2 focus:ring-yellow-500 text-sm"
                >
                  <option value="Todos">Estilos</option>
                  {ESTILOS_MUSICAIS.map(style => (
                    <option key={style} value={style}>{style}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {filteredGroups.map(grupo => {
              const isMember = meusGrupos.some(mg => mg.id === grupo.id);
              const pendingSolicitacao = minhasSolicitacoes.find(s => s.grupoId === grupo.id && s.status === 'pendente');
              
              return (
                <motion.div 
                  key={grupo.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  onClick={() => {
                    if (isMember) onSelectGroup(grupo);
                    else if (pendingSolicitacao) toast("Aguardando aprovação do administrador", { icon: '⏳' });
                    else setRequestPopup(grupo);
                  }}
                  className={cn(
                    "bg-slate-900/30 border p-4 rounded-2xl flex items-center gap-4 cursor-pointer transition-all border-l-4",
                    isMember ? "border-slate-800 hover:bg-slate-900 hover:border-l-yellow-500" : 
                    pendingSolicitacao ? "border-yellow-500/30 border-l-yellow-500 bg-yellow-500/5 cursor-default" :
                    "border-slate-800 hover:bg-slate-900 hover:border-l-yellow-500"
                  )}
                >
                  <div className="w-14 h-14 rounded-xl bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                    {grupo.logoUrl ? (
                      <img src={grupo.logoUrl} alt={grupo.nome} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-lg font-bold text-slate-600">{getInitials(grupo.nome)}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className={cn("font-bold truncate", pendingSolicitacao ? "text-yellow-500" : "text-white")}>{grupo.nome}</h4>
                    <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                      {pendingSolicitacao ? (
                        <span className="flex items-center gap-1.5 text-yellow-500/70 font-bold uppercase tracking-widest text-[9px]">
                          <Clock size={12} /> Aguardando aprovação
                        </span>
                      ) : (
                        <>
                          <span className="flex items-center gap-1"><Palette size={12} /> {grupo.estilos.join(', ')}</span>
                          <span className="flex items-center gap-1"><Users size={12} /> {grupo.totalMembros || 1} membros</span>
                        </>
                      )}
                    </div>
                  </div>
                  {pendingSolicitacao ? (
                    <Clock size={20} className="text-yellow-500" />
                  ) : (
                    <ChevronRight size={20} className="text-slate-600" />
                  )}
                </motion.div>
              );
            })}
          </div>
        </section>

        <motion.button 
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setIsCreateModalOpen(true)}
          className="fixed bottom-12 left-1/2 -translate-x-1/2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-black px-6 py-3 sm:px-8 sm:py-4 rounded-2xl sm:rounded-3xl shadow-2xl shadow-yellow-500/20 flex items-center gap-3 z-50 text-base sm:text-lg whitespace-nowrap"
        >
          <Plus size={24} /> CRIAR NOVO GRUPO
        </motion.button>

        <AnimatePresence>
          {isCreateModalOpen && (
            <GroupModal 
              onClose={() => setIsCreateModalOpen(false)} 
              onSuccess={(g) => {
                setIsCreateModalOpen(false);
                onSelectGroup(g);
              }}
            />
          )}

          {requestPopup && (
            <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setRequestPopup(null)}>
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                onClick={e => e.stopPropagation()}
                className="bg-slate-900 border border-slate-800 p-8 rounded-[2.5rem] max-w-sm w-full text-center"
              >
                <div className="w-20 h-20 bg-yellow-500/10 rounded-3xl flex items-center justify-center mx-auto mb-6">
                  <UserPlus size={40} className="text-yellow-500" />
                </div>
                <h3 className="text-xl font-bold mb-4">Solicitar Acesso</h3>
                <p className="text-slate-400 text-sm leading-relaxed mb-8">
                  Deseja solicitar acesso ao grupo <span className="text-slate-100 font-bold">{requestPopup.nome}</span>?
                </p>
                <div className="flex gap-4">
                  <button 
                    onClick={() => setRequestPopup(null)}
                    className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={handleRequestAccess}
                    disabled={isRequesting}
                    className="flex-1 py-4 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-2xl font-black transition-all disabled:opacity-50"
                  >
                    {isRequesting ? 'Enviando...' : 'Solicitar'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
