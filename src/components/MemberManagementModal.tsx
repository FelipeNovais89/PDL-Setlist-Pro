import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check, Trash2, Shield, User, Clock, Calendar, AlertCircle, Users, CheckCircle2, MoreVertical, Edit2, UserPlus, Mail } from 'lucide-react';
import { Solicitacao, Membro, Grupo } from '../types';
import { api } from '../services/api';
import { auth, db } from '../services/firebase';
import { toast } from 'react-hot-toast';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface MemberManagementModalProps {
  grupo: Grupo;
  onClose: () => void;
}

export function MemberManagementModal({ grupo, onClose }: MemberManagementModalProps) {
  const [activeTab, setActiveTab] = useState<'pending' | 'members'>('pending');
  const [pendingRequests, setPendingRequests] = useState<Solicitacao[]>([]);
  const [members, setMembers] = useState<Membro[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<Solicitacao | null>(null);
  const [selectedMember, setSelectedMember] = useState<Membro | null>(null);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [editRoleDetails, setEditRoleDetails] = useState<{
    papel: Membro['papel'];
    acesso: Membro['acesso'];
    expiracaoAcesso: string;
  } | null>(null);

  const isAdmin = grupo.admins.includes(auth.currentUser?.uid || '');
  const [approvalDetails, setApprovalDetails] = useState<{
    papel: Membro['papel'];
    acesso: Membro['acesso'];
    expiracaoAcesso: string;
  }>({
    papel: 'membro',
    acesso: 'ilimitado',
    expiracaoAcesso: format(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd')
  });

  useEffect(() => {
    loadData();
  }, [grupo.id]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [requests, membersList] = await Promise.all([
        api.getSolicitacoesPendentesParaAdmin([grupo]),
        api.getMembros(grupo.id)
      ]);
      setPendingRequests(requests.filter(r => r.grupoId === grupo.id));
      setMembers(membersList);
    } catch (error) {
      console.error("Error loading management data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedRequest) return;
    setIsProcessing(true);
    try {
      await api.aprovarSolicitacao(selectedRequest, {
        papel: approvalDetails.papel,
        acesso: approvalDetails.acesso,
        expiracaoAcesso: approvalDetails.acesso === 'temporario' ? approvalDetails.expiracaoAcesso : null
      });
      toast.success("Solicitação aprovada!");
      setSelectedRequest(null);
      loadData();
    } catch (error) {
      toast.error("Erro ao aprovar solicitação");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpdateMember = async () => {
    if (!selectedMember || !editRoleDetails) return;
    setIsProcessing(true);
    try {
      // If promoting to Admin, we need to update the group's admins list too
      if (editRoleDetails.papel === 'adm' && !grupo.admins.includes(selectedMember.userId)) {
        await api.updateGrupo(grupo.id, {
          admins: [...grupo.admins, selectedMember.userId]
        });
      } else if (editRoleDetails.papel !== 'adm' && grupo.admins.includes(selectedMember.userId)) {
        // Demoting from Admin
        const otherAdmins = grupo.admins.filter(id => id !== selectedMember.userId);
        if (otherAdmins.length === 0) {
          toast.error("O grupo deve ter pelo menos um administrador.");
          setIsProcessing(false);
          return;
        }
        await api.updateGrupo(grupo.id, { admins: otherAdmins });
      }

      await api.atualizarMembro(grupo.id, selectedMember.userId, {
        papel: editRoleDetails.papel,
        acesso: editRoleDetails.acesso,
        expiracaoAcesso: editRoleDetails.acesso === 'temporario' ? editRoleDetails.expiracaoAcesso : null
      });
      toast.success("Membro atualizado!");
      setSelectedMember(null);
      setEditRoleDetails(null);
      loadData();
    } catch (error) {
      toast.error("Erro ao atualizar membro");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveMember = async (member: Membro) => {
    const isDemotingSelf = member.userId === auth.currentUser?.uid;
    if (isDemotingSelf && grupo.admins.length === 1 && grupo.admins[0] === member.userId) {
      toast.error("Você é o único administrador. Indique outro Adm antes de sair.");
      return;
    }

    if (!confirm(`Tem certeza que deseja remover ${member.userName} do grupo?`)) return;

    setIsProcessing(true);
    try {
      // If was admin, remove from admins list
      if (grupo.admins.includes(member.userId)) {
        const otherAdmins = grupo.admins.filter(id => id !== member.userId);
        await api.updateGrupo(grupo.id, { admins: otherAdmins });
      }
      
      await api.removerMembro(grupo.id, member.userId);
      toast.success("Membro removido!");
      loadData();
    } catch (error) {
      toast.error("Erro ao remover membro");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setIsProcessing(true);
    try {
      await api.convidarMembro(grupo, inviteEmail.trim());
      toast.success("Convite enviado (Solicitação pendente criada)");
      setIsInviteModalOpen(false);
      setInviteEmail('');
      loadData();
    } catch (error: any) {
      toast.error(error.message || "Erro ao convidar usuário");
    } finally {
      setIsProcessing(false);
    }
  };

  const getRoleBadgeColor = (role: Membro['papel']) => {
    switch (role) {
      case 'adm': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
      case 'membro': return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
      case 'editor': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'visualizador': return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
      case 'convidado': return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      default: return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  const handleReject = async (solicitacao: Solicitacao) => {
    try {
      await api.rejeitarSolicitacao(solicitacao);
      toast.success("Solicitação rejeitada");
      loadData();
    } catch (error) {
      toast.error("Erro ao rejeitar solicitação");
    }
  };

  return (
    <div className="fixed inset-0 z-[700] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        onClick={e => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-[2.5rem] overflow-hidden flex flex-col shadow-2xl max-h-[90vh]"
      >
        <div className="p-6 md:p-8 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-xl md:text-2xl font-black tracking-tight text-white flex items-center gap-3">
              <Users className="text-yellow-500" /> GERENCIAR GRUPO
            </h2>
            <p className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mt-1">{grupo.nome}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-2xl text-slate-500 transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex border-b border-slate-800">
          <button 
            onClick={() => setActiveTab('pending')}
            className={`flex-1 py-4 text-xs font-black uppercase tracking-widest transition-all relative ${activeTab === 'pending' ? 'text-yellow-500' : 'text-slate-500 hover:text-slate-300'}`}
          >
            Pendentes
            {pendingRequests.length > 0 && (
              <span className="ml-2 bg-red-500 text-white text-[10px] w-5 h-5 rounded-full inline-flex items-center justify-center translate-y-[-1px]">
                {pendingRequests.length}
              </span>
            )}
            {activeTab === 'pending' && <motion.div layoutId="tab-active" className="absolute bottom-0 left-0 right-0 h-1 bg-yellow-500" />}
          </button>
          <button 
            onClick={() => setActiveTab('members')}
            className={`flex-1 py-4 text-xs font-black uppercase tracking-widest transition-all relative ${activeTab === 'members' ? 'text-yellow-500' : 'text-slate-500 hover:text-slate-300'}`}
          >
            Membros
            {activeTab === 'members' && <motion.div layoutId="tab-active" className="absolute bottom-0 left-0 right-0 h-1 bg-yellow-500" />}
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 md:p-8 custom-scrollbar min-h-[300px]">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-4">
              <div className="w-10 h-10 border-4 border-slate-800 border-t-yellow-500 rounded-full animate-spin" />
              <span className="text-xs font-bold uppercase tracking-widest">Carregando...</span>
            </div>
          ) : activeTab === 'pending' ? (
            <div className="space-y-4">
              {pendingRequests.length === 0 ? (
                <div className="text-center py-20">
                  <div className="w-16 h-16 bg-slate-800/50 rounded-3xl flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 size={32} className="text-slate-700" />
                  </div>
                  <p className="text-slate-500 text-sm font-medium">Nenhuma solicitação pendente</p>
                </div>
              ) : (
                pendingRequests.map(req => (
                  <motion.div 
                    key={req.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="bg-slate-800/50 border border-slate-800 p-4 rounded-2xl flex flex-wrap items-center gap-4"
                  >
                    <div className="w-12 h-12 rounded-xl bg-slate-700 overflow-hidden shrink-0 border border-slate-600">
                      {req.userPhoto ? (
                        <img src={req.userPhoto} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-700 text-slate-400">
                          <User size={20} />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <h4 className="text-sm font-bold text-white">{req.userName}</h4>
                      <p className="text-[10px] text-slate-400">{req.userEmail}</p>
                      <div className="flex items-center gap-2 mt-1 text-[9px] text-slate-500 uppercase font-black tracking-widest">
                        <Clock size={10} />
                        {req.criadoEm ? format(req.criadoEm.toDate ? req.criadoEm.toDate() : new Date(req.criadoEm), "dd 'de' MMM, HH:mm", { locale: ptBR }) : 'Agora'}
                      </div>
                    </div>
                    <div className="flex gap-2 w-full md:w-auto">
                      <button 
                        onClick={() => handleReject(req)}
                        className="p-3 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-xl transition-all"
                      >
                        <X size={20} />
                      </button>
                      <button 
                        onClick={() => setSelectedRequest(req)}
                        className="flex-1 md:flex-none px-6 py-3 bg-green-500 hover:bg-green-400 text-slate-950 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-2"
                      >
                        <Check size={18} /> APROVAR
                      </button>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {isAdmin && (
                <div className="flex justify-end mb-4">
                  <button 
                    onClick={() => setIsInviteModalOpen(true)}
                    className="px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <UserPlus size={14} /> Adicionar Adm / Convidar
                  </button>
                </div>
              )}

              {members.length === 0 ? (
                <div className="text-center py-20">
                  <div className="w-16 h-16 bg-slate-800/50 rounded-3xl flex items-center justify-center mx-auto mb-4">
                    <Users size={32} className="text-slate-700" />
                  </div>
                  <p className="text-slate-500 text-sm font-medium">Nenhum membro encontrado</p>
                </div>
              ) : (
                members.map(member => (
                  <motion.div 
                    key={member.userId}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="bg-slate-800/20 border border-slate-800 p-4 rounded-2xl flex flex-wrap items-center gap-4 group"
                  >
                    <div className="w-12 h-12 rounded-xl bg-slate-700 overflow-hidden shrink-0 border border-slate-700">
                      {member.userPhoto ? (
                        <img src={member.userPhoto} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-700 text-slate-400">
                          <User size={20} />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-white">{member.userName}</h4>
                        <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-tighter border ${getRoleBadgeColor(member.papel)}`}>
                          {member.papel}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500">{member.userEmail || 'Sem e-mail'}</p>
                      
                      <div className="flex items-center gap-3 mt-1.5">
                        <div className="flex items-center gap-1.5 text-[9px] text-slate-500 uppercase font-black tracking-widest pr-3 border-r border-slate-800">
                          <Calendar size={10} className="text-slate-600" />
                          {member.entradoEm ? format(member.entradoEm.toDate ? member.entradoEm.toDate() : new Date(member.entradoEm), "dd/MM/yyyy") : '--/--/----'}
                        </div>
                        <div className="flex items-center gap-1.5 text-[9px] text-slate-500 uppercase font-black tracking-widest">
                          <Clock size={10} className="text-slate-600" />
                          {member.acesso === 'temporario' ? (
                            <span className="text-orange-500/80">Expira: {member.expiracaoAcesso ? format(new Date(member.expiracaoAcesso), "dd/MM/yyyy") : '?'}</span>
                          ) : (
                            <span className="text-slate-600">Ilimitado</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          onClick={() => {
                            setSelectedMember(member);
                            setEditRoleDetails({
                              papel: member.papel,
                              acesso: member.acesso,
                              expiracaoAcesso: member.expiracaoAcesso || format(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd')
                            });
                          }}
                          className="p-2 hover:bg-yellow-500/10 text-slate-400 hover:text-yellow-500 rounded-lg transition-all"
                          title="Editar Papel"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button 
                          onClick={() => handleRemoveMember(member)}
                          className="p-2 hover:bg-red-500/10 text-slate-400 hover:text-red-500 rounded-lg transition-all"
                          title="Remover Membro"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </motion.div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Edit Role Modal */}
        <AnimatePresence>
          {selectedMember && editRoleDetails && (
            <div className="fixed inset-0 z-[800] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-slate-900 border border-slate-800 p-8 rounded-[2.5rem] max-w-sm w-full shadow-2xl"
              >
                <div className="flex flex-col items-center mb-6">
                  <div className="w-16 h-16 rounded-2xl bg-slate-800 overflow-hidden mb-3 border border-slate-700">
                    <img src={selectedMember.userPhoto} className="w-full h-full object-cover" />
                  </div>
                  <h3 className="text-lg font-bold text-center">{selectedMember.userName}</h3>
                  <p className="text-[10px] uppercase font-black tracking-widest text-slate-500">Editar Membro</p>
                </div>
                
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1">Papel / Função</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['adm', 'membro', 'editor', 'visualizador', 'convidado'] as const).map(p => (
                        <button
                          key={p}
                          disabled={isProcessing}
                          onClick={() => setEditRoleDetails({ ...editRoleDetails, papel: p })}
                          className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                            editRoleDetails.papel === p 
                              ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                              : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600 outline-none'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1">Duração do Acesso</label>
                    <div className="flex gap-2">
                      <button
                        disabled={isProcessing}
                        onClick={() => setEditRoleDetails({ ...editRoleDetails, acesso: 'ilimitado' })}
                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                          editRoleDetails.acesso === 'ilimitado' 
                            ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600 outline-none'
                        }`}
                      >
                        Ilimitado
                      </button>
                      <button
                        disabled={isProcessing}
                        onClick={() => setEditRoleDetails({ ...editRoleDetails, acesso: 'temporario' })}
                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                          editRoleDetails.acesso === 'temporario' 
                            ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600 outline-none'
                        }`}
                      >
                        Temporário
                      </button>
                    </div>
                  </div>

                  {editRoleDetails.acesso === 'temporario' && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="space-y-2"
                    >
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1 flex items-center gap-2">
                        <Calendar size={12} /> Data de Expiração
                      </label>
                      <input 
                        type="date"
                        value={editRoleDetails.expiracaoAcesso}
                        onChange={e => setEditRoleDetails({ ...editRoleDetails, expiracaoAcesso: e.target.value })}
                        className="w-full bg-slate-800 border-2 border-slate-700 h-12 px-4 rounded-xl focus:outline-none focus:border-yellow-500 text-sm font-bold text-white"
                      />
                    </motion.div>
                  )}
                </div>

                <div className="flex gap-4 mt-10">
                  <button 
                    onClick={() => { setSelectedMember(null); setEditRoleDetails(null); }}
                    className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300 outline-none"
                    disabled={isProcessing}
                  >
                    Voltar
                  </button>
                  <button 
                    onClick={handleUpdateMember}
                    disabled={isProcessing}
                    className="flex-1 py-4 bg-green-500 hover:bg-green-400 text-slate-950 rounded-2xl font-black transition-all flex items-center justify-center"
                  >
                    {isProcessing ? <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" /> : 'SALVAR'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Invite/Add Admin Modal */}
        <AnimatePresence>
          {isInviteModalOpen && (
            <div className="fixed inset-0 z-[800] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-slate-900 border border-slate-800 p-8 rounded-[2.5rem] max-w-sm w-full shadow-2xl"
              >
                <div className="w-16 h-16 bg-yellow-500/10 rounded-3xl flex items-center justify-center mx-auto mb-4 border border-yellow-500/20">
                  <Mail size={32} className="text-yellow-500" />
                </div>
                <h3 className="text-xl font-bold mb-2 text-center">Convidar Membro</h3>
                <p className="text-xs text-slate-400 text-center mb-8 px-4">
                  Digite o e-mail do usuário para promovê-lo a administrador ou enviar um convite.
                </p>

                <form onSubmit={handleInvite} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1">E-mail</label>
                    <input 
                      type="email"
                      required
                      placeholder="usuario@email.com"
                      value={inviteEmail}
                      onChange={e => setInviteEmail(e.target.value)}
                      className="w-full bg-slate-800 border-2 border-slate-700 h-14 px-5 rounded-2xl focus:outline-none focus:border-yellow-500 text-white placeholder:text-slate-600 transition-all"
                    />
                  </div>

                  <div className="flex gap-4 pt-4">
                    <button 
                      type="button"
                      onClick={() => setIsInviteModalOpen(false)}
                      className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      disabled={isProcessing}
                      className="flex-1 py-4 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-2xl font-black transition-all flex items-center justify-center"
                    >
                      {isProcessing ? <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" /> : 'CONVIDAR'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Approval Details Modal */}
        <AnimatePresence>
          {selectedRequest && (
            <div className="fixed inset-0 z-[800] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-slate-900 border border-slate-800 p-8 rounded-[2.5rem] max-w-sm w-full shadow-2xl"
              >
                <h3 className="text-xl font-bold mb-6 text-center">Configurar Acesso</h3>
                
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1">Papel / Função</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['membro', 'editor', 'visualizador', 'convidado'] as const).map(p => (
                        <button
                          key={p}
                          onClick={() => setApprovalDetails({ ...approvalDetails, papel: p })}
                          className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                            approvalDetails.papel === p 
                              ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                              : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1">Duração do Acesso</label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setApprovalDetails({ ...approvalDetails, acesso: 'ilimitado' })}
                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                          approvalDetails.acesso === 'ilimitado' 
                            ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        Ilimitado
                      </button>
                      <button
                        onClick={() => setApprovalDetails({ ...approvalDetails, acesso: 'temporario' })}
                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                          approvalDetails.acesso === 'temporario' 
                            ? 'bg-yellow-500 border-yellow-500 text-slate-950' 
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        Temporário
                      </button>
                    </div>
                  </div>

                  {approvalDetails.acesso === 'temporario' && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="space-y-2"
                    >
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1 flex items-center gap-2">
                        <Calendar size={12} /> Data de Expiração
                      </label>
                      <input 
                        type="date"
                        value={approvalDetails.expiracaoAcesso}
                        onChange={e => setApprovalDetails({ ...approvalDetails, expiracaoAcesso: e.target.value })}
                        className="w-full bg-slate-800 border-2 border-slate-700 h-12 px-4 rounded-xl focus:outline-none focus:border-yellow-500 text-sm font-bold text-white"
                      />
                    </motion.div>
                  )}
                </div>

                <div className="flex gap-4 mt-10">
                  <button 
                    onClick={() => setSelectedRequest(null)}
                    className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold transition-all text-slate-300"
                  >
                    Voltar
                  </button>
                  <button 
                    onClick={handleApprove}
                    className="flex-1 py-4 bg-green-500 hover:bg-green-400 text-slate-950 rounded-2xl font-black transition-all"
                  >
                    CONFIRMAR
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
