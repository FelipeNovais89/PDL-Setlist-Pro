import { collection, doc, getDocs, getDoc, setDoc, updateDoc, deleteDoc, query, orderBy, serverTimestamp, where, writeBatch, onSnapshot, increment, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db, auth, handleFirestoreError, runWithFirestoreRetry } from './firebase';
import { Song, Setlist, Evaluation, SongRatings, BlockEvaluation, BlockRatings, SongHistoryRecord, SavedSubBlock, Grupo, Membro, Solicitacao, UserProfile, Ensaio } from '../types';
import { PDL_GROUP_ID } from '../constants';

const enrichWithUserProfile = async <T extends { userId: string, userName?: string, userPhoto?: string }>(items: T[]): Promise<T[]> => {
  return Promise.all(items.map(async (item) => {
    if (!item.userId) return item;
    try {
      const userDoc = await getDoc(doc(db, 'users', item.userId));
      if (userDoc.exists()) {
        const userData = userDoc.data();
        if (userData.customDisplayName || userData.customPhotoURL) {
          return {
            ...item,
            userName: userData.customDisplayName || item.userName,
            userPhoto: userData.customPhotoURL || item.userPhoto
          };
        }
      }
    } catch (e) {
      // ignore
    }
    return item;
  }));
};

export const api = {
  // Groups Management
  getGrupos: async (): Promise<Grupo[]> => {
    try {
      const q = query(collection(db, 'grupos'), orderBy('nome', 'asc'));
      const snapshot = await runWithFirestoreRetry(() => getDocs(q));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Grupo));
    } catch (error) {
      console.warn("Aviso ao carregar grupos (pode estar offline):", error);
      return [];
    }
  },

  getUserGrupos: async (userId: string): Promise<Grupo[]> => {
    try {
      const userDoc = await runWithFirestoreRetry(() => getDoc(doc(db, 'users', userId)));
      if (!userDoc.exists()) return [];
      
      const gruposIds = userDoc.data().gruposIds || [];
      if (gruposIds.length === 0) return [];

      // Firestore 'in' query supports up to 30 items
      const chunks = [];
      for (let i = 0; i < gruposIds.length; i += 30) {
        chunks.push(gruposIds.slice(i, i + 30));
      }

      const allGrupos: Grupo[] = [];
      for (const chunk of chunks) {
        const q = query(collection(db, 'grupos'), where('id', 'in', chunk));
        const snapshot = await runWithFirestoreRetry(() => getDocs(q));
        allGrupos.push(...snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Grupo)));
      }

      return allGrupos;
    } catch (error) {
      console.warn("Aviso ao carregar grupos do usuário (pode estar offline):", error);
      return [];
    }
  },

  getAdminGrupos: async (userId: string): Promise<Grupo[]> => {
    try {
      const q = query(collection(db, 'grupos'), where('admins', 'array-contains', userId));
      const snapshot = await runWithFirestoreRetry(() => getDocs(q));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Grupo));
    } catch (error) {
      console.warn("Aviso ao carregar grupos administrativos (pode estar offline):", error);
      return [];
    }
  },

  getGruposOndeIMembro: async (userId: string): Promise<Grupo[]> => {
    // This is more complex because members are in subcollections
    // For now we'll rely on the fact that if they are in a group, their activeGroupId was set
    // Or we fetch all groups and check? No, let's keep it simple.
    // If we need a list of ALL groups the user belongs to (even non-admin):
    // Realistically we need a collection group query or a top-level memberships collection
    // In this app environment, let's assume we fetch all groups and filter? 
    // No, let's just return admin groups for now and handle activeGroupId selection
    return api.getUserGrupos(userId);
  },

  createGrupo: async (grupo: Partial<Grupo>): Promise<{ id: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const batch = writeBatch(db);
    const grupoId = grupo.id || doc(collection(db, 'grupos')).id;
    const grupoRef = doc(db, 'grupos', grupoId);
    const userRef = doc(db, 'users', user.uid);
    
    const newGrupo = {
      ...grupo,
      id: grupoId,
      admins: [user.uid],
      criadoPor: user.uid,
      criadoEm: serverTimestamp(),
      totalMembros: 1
    };

    batch.set(grupoRef, newGrupo);

    const membroRef = doc(db, `grupos/${grupoId}/membros/${user.uid}`);
    const newMembro: Membro = {
      userId: user.uid,
      userName: user.displayName || "Usuário",
      userEmail: user.email || "",
      userPhoto: user.photoURL || "",
      papel: 'adm',
      acesso: 'ilimitado',
      expiracaoAcesso: null,
      aprovadoPor: 'system',
      entradoEm: serverTimestamp()
    };

    batch.set(membroRef, newMembro);
    
    // Add group to user profiles
    batch.set(userRef, { 
      uid: user.uid,
      gruposIds: arrayUnion(grupoId) 
    }, { merge: true });

    try {
      await runWithFirestoreRetry(() => batch.commit());
      return { id: grupoId };
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'grupos');
    }
  },

  updateGrupo: async (grupoId: string, data: Partial<Grupo>): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const grupoRef = doc(db, 'grupos', grupoId);
    try {
      await runWithFirestoreRetry(() => updateDoc(grupoRef, {
        ...data,
        atualizadoEm: serverTimestamp()
      }));
    } catch (error) {
      throw handleFirestoreError(error, 'update', 'grupos');
    }
  },

  requestAccess: async (grupoId: string, grupoNome: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const solicitacaoId = `${auth.currentUser.uid}_${grupoId}`;
    const docRef = doc(db, 'solicitacoes', solicitacaoId);
    
    // Fetch group to get current admins
    const groupDoc = await getDoc(doc(db, 'grupos', grupoId));
    const grupoAdmins = groupDoc.exists() ? (groupDoc.data().admins || []) : [];

    const solicitacao: Partial<Solicitacao> = {
      userId: auth.currentUser.uid,
      userName: auth.currentUser.displayName || "Usuário",
      userEmail: auth.currentUser.email || "",
      userPhoto: auth.currentUser.photoURL || "",
      grupoId,
      grupoNome,
      grupoAdmins,
      status: 'pendente',
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    };

    try {
      await runWithFirestoreRetry(() => setDoc(docRef, solicitacao));
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'solicitacoes');
    }
  },

  getMySolicitacoes: async (userId: string): Promise<Solicitacao[]> => {
    try {
      const q = query(collection(db, 'solicitacoes'), where('userId', '==', userId));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Solicitacao));
    } catch (error) {
      console.error("Erro ao buscar minhas solicitações:", error);
      return [];
    }
  },

  getSolicitacoesPendentesParaAdmin: async (adminGroups: Grupo[]): Promise<Solicitacao[]> => {
    if (!auth.currentUser || adminGroups.length === 0) return [];
    
    const q = query(
      collection(db, 'solicitacoes'), 
      where('grupoAdmins', 'array-contains', auth.currentUser.uid),
      where('status', '==', 'pendente')
    );
    const snapshot = await getDocs(q);
    const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Solicitacao));
    return enrichWithUserProfile(docs);
  },

  subscribeToSolicitacoesPendentes: (adminGroups: Grupo[], callback: (solicitacoes: Solicitacao[]) => void) => {
    if (!auth.currentUser || adminGroups.length === 0) {
      callback([]);
      return () => {};
    }

    // Using array-contains on grupoAdmins is much more efficient and statically analyzable for rules
    const q = query(
      collection(db, 'solicitacoes'), 
      where('grupoAdmins', 'array-contains', auth.currentUser.uid),
      where('status', '==', 'pendente')
    );

    return onSnapshot(q, async (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Solicitacao));
      const enrichedDocs = await enrichWithUserProfile(docs);
      callback(enrichedDocs);
    });
  },

  aprovarSolicitacao: async (solicitacao: Solicitacao, subMembro: Partial<Membro>): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const batch = writeBatch(db);
    
    const solicitacaoRef = doc(db, 'solicitacoes', solicitacao.id);
    const membroRef = doc(db, `grupos/${solicitacao.grupoId}/membros/${solicitacao.userId}`);
    const grupoRef = doc(db, 'grupos', solicitacao.grupoId);
    const userRef = doc(db, 'users', solicitacao.userId);

    batch.update(solicitacaoRef, { 
      status: 'aprovado',
      atualizadoEm: serverTimestamp() 
    });

    const newMembro: Membro = {
      userId: solicitacao.userId,
      userName: solicitacao.userName,
      userEmail: solicitacao.userEmail,
      userPhoto: solicitacao.userPhoto,
      papel: subMembro.papel || 'membro',
      acesso: subMembro.acesso || 'ilimitado',
      expiracaoAcesso: subMembro.expiracaoAcesso || null,
      aprovadoPor: auth.currentUser.uid,
      entradoEm: serverTimestamp()
    };

    batch.set(membroRef, newMembro);
    batch.update(grupoRef, { totalMembros: increment(1) });
    
    // Add to user profile gruposIds
    batch.set(userRef, {
      uid: solicitacao.userId,
      gruposIds: arrayUnion(solicitacao.grupoId)
    }, { merge: true });

    try {
      await runWithFirestoreRetry(() => batch.commit());
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'aprovar_solicitacao');
    }
  },

  rejeitarSolicitacao: async (solicitacao: Solicitacao): Promise<void> => {
    const batch = writeBatch(db);
    const solicitacaoRef = doc(db, 'solicitacoes', solicitacao.id);
    const userRef = doc(db, 'users', solicitacao.userId);

    batch.update(solicitacaoRef, { 
      status: 'rejeitado',
      atualizadoEm: serverTimestamp()
    });

    // Remove from user profile gruposIds as requested (just in case)
    batch.set(userRef, {
      gruposIds: arrayRemove(solicitacao.grupoId)
    }, { merge: true });

    try {
      await runWithFirestoreRetry(() => batch.commit());
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'rejeitar_solicitacao');
    }
  },

  getMembros: async (grupoId: string): Promise<Membro[]> => {
    try {
      const q = query(collection(db, `grupos/${grupoId}/membros`), orderBy('entradoEm', 'desc'));
      const snapshot = await runWithFirestoreRetry(() => getDocs(q));
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as unknown as Membro));
      return enrichWithUserProfile(docs);
    } catch (error) {
      console.warn("Aviso ao buscar membros (pode estar offline):", error);
      return [];
    }
  },

  removerMembro: async (grupoId: string, userId: string): Promise<void> => {
    const batch = writeBatch(db);
    const membroRef = doc(db, `grupos/${grupoId}/membros/${userId}`);
    const userRef = doc(db, 'users', userId);
    const grupoRef = doc(db, 'grupos', grupoId);

    batch.delete(membroRef);
    batch.update(grupoRef, { totalMembros: increment(-1) });
    batch.set(userRef, {
      gruposIds: arrayRemove(grupoId)
    }, { merge: true });

    try {
      await runWithFirestoreRetry(() => batch.commit());
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'remover_membro');
    }
  },

  atualizarMembro: async (grupoId: string, userId: string, data: Partial<Membro>): Promise<void> => {
    try {
      const membroRef = doc(db, `grupos/${grupoId}/membros/${userId}`);
      await runWithFirestoreRetry(() => updateDoc(membroRef, data));
    } catch (error) {
      throw handleFirestoreError(error, 'update', 'membros');
    }
  },

  convidarMembro: async (grupo: Grupo, userEmail: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    
    // First, try to find if user is already in users collection (by email)
    const q = query(collection(db, 'users'), where('email', '==', userEmail.toLowerCase()));
    const snapshot = await getDocs(q);
    
    if (snapshot.empty) {
      // User not found in our searchable records
      // In a real app we'd trigger an email invite
      throw new Error("Usuário não encontrado. Peça para o usuário acessar o app pelo menos uma vez.");
    }

    const userData = snapshot.docs[0].data();
    const userId = snapshot.docs[0].id;

    // Check if already member
    const memberDoc = await getDoc(doc(db, `grupos/${grupo.id}/membros/${userId}`));
    if (memberDoc.exists()) {
      throw new Error("Este usuário já é membro do grupo.");
    }

    // Create a pre-approved solicitation
    const solicitacaoId = `${userId}_${grupo.id}`;
    const docRef = doc(db, 'solicitacoes', solicitacaoId);
    
    const solicitacao: Partial<Solicitacao> = {
      userId: userId,
      userName: userData.displayName || "Usuário",
      userEmail: userData.email || userEmail,
      userPhoto: userData.photoURL || "",
      grupoId: grupo.id,
      grupoNome: grupo.nome,
      grupoAdmins: grupo.admins,
      status: 'pendente', // It starts as pending but maybe the admin can approve it immediately?
      // Actually, if it's an "invite", the admin is ALREADY approving it.
      // But we need the user to "accept" maybe? 
      // The requirement says "criar solicitação pré-aprovada".
      // Let's implement it so the admin can approve it right away or suggest a role.
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    };

    await runWithFirestoreRetry(() => setDoc(docRef, solicitacao));
  },

  // Saved Sub-Blocks (Banco de Blocos)
  getSavedSubBlocks: async (groupId?: string): Promise<SavedSubBlock[]> => {
    if (!auth.currentUser) return [];
    const path = `bloquinhosSalvos`;
    const uid = auth.currentUser.uid;
    
    try {
      // Fetch everything to ensure no document is missed due to missing fields in current 'where' clauses
      const snapshot = await runWithFirestoreRetry(() => getDocs(collection(db, path)));
      const results: SavedSubBlock[] = [];
      
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        // Show if:
        // 1. It belongs to the active group
        // 2. It belongs to the legacy field groupId
        // 3. The current user is the creator
        // 4. It has NO group and NO creator (legacy global)
        const matchesGroup = groupId && (data.grupoId === groupId || data.groupId === groupId);
        const isOwner = data.criadoPor === uid;
        const isLegacyGlobal = !data.grupoId && !data.groupId && !data.criadoPor;

        if (matchesGroup || isOwner || isLegacyGlobal || !groupId) {
          results.push({ id: doc.id, ...data } as unknown as SavedSubBlock);
        }
      });
      
      // Sort in memory
      results.sort((a, b) => {
        const dateA = b.criadoEm?.toDate?.() || new Date(b.criadoEm || 0);
        const dateB = a.criadoEm?.toDate?.() || new Date(a.criadoEm || 0);
        return dateB.getTime() - dateA.getTime();
      });

      console.log(`[Diagnostic - Sub-Blocks] groupId: ${groupId}, results: ${results.length}`);
      return results;
    } catch (error) {
      console.error("Erro ao carregar sub-blocos:", error);
      return [];
    }
  },

  saveSavedSubBlock: async (subBlock: Partial<SavedSubBlock>, groupId?: string): Promise<{ id: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `bloquinhosSalvos`;
    try {
      if (subBlock.id) {
        const docRef = doc(db, path, subBlock.id);
        const { id, ...data } = subBlock;
        await runWithFirestoreRetry(() => updateDoc(docRef, { 
          ...data, 
          atualizadoEm: serverTimestamp(),
          ...(groupId && { grupoId: groupId })
        }));
        return { id: subBlock.id };
      } else {
        const newDocRef = doc(collection(db, path));
        await runWithFirestoreRetry(() => setDoc(newDocRef, { 
          ...subBlock, 
          criadoPor: user.uid,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
          ...(groupId && { grupoId: groupId })
        }));
        return { id: newDocRef.id };
      }
    } catch (error) {
      throw handleFirestoreError(error, 'write', path);
    }
  },

  deleteSavedSubBlock: async (id: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const path = `bloquinhosSalvos/${id}`;
    try {
      await runWithFirestoreRetry(() => deleteDoc(doc(db, "bloquinhosSalvos", id)));
    } catch (error) {
      throw handleFirestoreError(error, 'delete', path);
    }
  },

  // songId here is the ID in the user's song collection
  saveEvaluation: async (songId: string, evaluation: Partial<Evaluation>): Promise<{ dataProximoLembrete: any }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `musicas/${songId}/avaliacoes/${user.uid}`;
    try {
      const docRef = doc(db, path);
      await setDoc(docRef, { 
        ...evaluation, 
        userId: user.uid,
        userName: user.displayName || "Usuário",
        userPhoto: user.photoURL || "",
        updatedAt: serverTimestamp() 
      }, { merge: true });

      // Save to history as well
      const mediaGeral = ( (evaluation.conhecimento || 0) + (evaluation.ensaio || 0) + (evaluation.show || 0) ) / 3;
      await api.saveSongHistoryRecord(songId, {
        conhecimento: evaluation.conhecimento || 0,
        ensaio: evaluation.ensaio || 0,
        show: evaluation.show || 0,
        mediaGeral,
        comentario: evaluation.comentarioConhecimento || evaluation.comentarioEnsaio || evaluation.comentarioShow || ""
      });

      // Recalculate Median and Update Reminder
      const reminderData = await api.updateSongReminder(songId);
      return reminderData;

    } catch (error) {
      throw handleFirestoreError(error, 'write', path);
    }
  },

  saveSongHistoryRecord: async (songId: string, record: Partial<SongHistoryRecord>): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `musicas/${songId}/historico`;
    try {
      const docRef = doc(collection(db, path));
      await runWithFirestoreRetry(() => setDoc(docRef, {
        ...record,
        userId: user.uid,
        userName: user.displayName || "Usuário",
        data: serverTimestamp()
      }));
    } catch (error) {
      throw handleFirestoreError(error, 'write', path);
    }
  },

  getSongHistory: async (songId: string): Promise<SongHistoryRecord[]> => {
    if (!auth.currentUser) return [];
    const path = `musicas/${songId}/historico`;
    try {
      const q = query(
        collection(db, path), 
        where('userId', '==', auth.currentUser.uid),
        orderBy('data', 'desc')
      );
      const snapshot = await runWithFirestoreRetry(() => getDocs(q));
      return snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data(),
        data: doc.data().data // will be converted later
      } as unknown as SongHistoryRecord));
    } catch (error) {
      console.warn("Aviso ao carregar histórico (pode estar offline):", error);
      return [];
    }
  },

  updateSongReminder: async (songId: string): Promise<{ dataProximoLembrete: any }> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const history = await api.getSongHistory(songId);
    if (history.length === 0) return { dataProximoLembrete: null };

    // Calculate Median
    const values = history.map(h => h.mediaGeral).sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 !== 0 ? values[mid] : (values[mid - 1] + values[mid]) / 2;

    // Determine Frequency
    let frequencyDays = 1;
    let frequencyLabel: any = "diario";
    if (median >= 4.0) { frequencyDays = 60; frequencyLabel = "bimestral"; }
    else if (median >= 3.0) { frequencyDays = 30; frequencyLabel = "mensal"; }
    else if (median >= 2.0) { frequencyDays = 7; frequencyLabel = "semanal"; }
    else { frequencyDays = 1; frequencyLabel = "diario"; }

    // Calculate Next Reminder
    const lastRecord = history[0];
    const lastDate = (lastRecord.data as any)?.toDate?.() || new Date(lastRecord.data as any);
    const nextDate = new Date(lastDate);
    nextDate.setDate(nextDate.getDate() + frequencyDays);

    // Save to user's song doc
    const userSongPath = `users/${auth.currentUser.uid}/songs/${songId}`;
    try {
      await runWithFirestoreRetry(() => updateDoc(doc(db, userSongPath), {
        dataProximoLembrete: nextDate.toISOString(),
        frequenciaLembrete: frequencyLabel,
        medianaHistorica: Number(median.toFixed(2))
      }));
      return { dataProximoLembrete: nextDate.toISOString() };
    } catch (error) {
      console.error("Erro ao atualizar lembrete no doc do usuário:", error);
      return { dataProximoLembrete: null };
    }
  },

  getSongRatings: async (songId: string): Promise<SongRatings> => {
    const path = `musicas/${songId}/avaliacoes`;
    try {
      const [ratingsSnapshot, history] = await Promise.all([
        getDocs(collection(db, path)),
        api.getSongHistory(songId)
      ]);
      
      const evals = ratingsSnapshot.docs.map(doc => doc.data() as Evaluation);
      
      // Find last show rating in history (already ordered by data desc)
      const lastHistoryWithShow = history.find(h => h.show && h.show > 0);
      const lastShowRating = lastHistoryWithShow?.show;

      if (evals.length === 0) {
        return { conhecimento: 0, ensaio: 0, show: 0, geral: 0, totalVotos: 0, lastShowRating };
      }

      const sum = evals.reduce((acc, curr) => ({
        conhecimento: acc.conhecimento + curr.conhecimento,
        ensaio: acc.ensaio + curr.ensaio,
        show: acc.show + curr.show,
      }), { conhecimento: 0, ensaio: 0, show: 0 });

      const count = evals.length;
      const avgConhecimento = sum.conhecimento / count;
      const avgEnsaio = sum.ensaio / count;
      const avgShow = sum.show / count;
      const avgGeral = (avgConhecimento + avgEnsaio + avgShow) / 3;

      return {
        conhecimento: Number(avgConhecimento.toFixed(1)),
        ensaio: Number(avgEnsaio.toFixed(1)),
        show: Number(avgShow.toFixed(1)),
        geral: Number(avgGeral.toFixed(1)),
        totalVotos: count,
        lastShowRating
      };
    } catch (error) {
      console.error("Erro ao carregar avaliações:", error);
      return { conhecimento: 0, ensaio: 0, show: 0, geral: 0, totalVotos: 0 };
    }
  },

  getUserEvaluation: async (songId: string): Promise<Evaluation | null> => {
    if (!auth.currentUser) return null;
    const path = `musicas/${songId}/avaliacoes/${auth.currentUser.uid}`;
    try {
      const snapshot = await runWithFirestoreRetry(() => getDoc(doc(db, path)));
      if (snapshot.exists()) {
        return snapshot.data() as Evaluation;
      }
      return null;
    } catch (error) {
      console.warn("Aviso ao carregar avaliação do usuário (pode estar offline):", error);
      return null;
    }
  },

  // Block Evaluations
  saveBlockEvaluation: async (setlistId: string, blocoId: string, evaluation: Partial<BlockEvaluation>): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `setlists/${setlistId}/blocos/${blocoId}/avaliacoes/${user.uid}`;
    try {
      const docRef = doc(db, path);
      await runWithFirestoreRetry(() => setDoc(docRef, { 
        ...evaluation, 
        userId: user.uid,
        userName: user.displayName || "Usuário",
        userPhoto: user.photoURL || "",
        updatedAt: serverTimestamp() 
      }, { merge: true }));
    } catch (error) {
      throw handleFirestoreError(error, 'write', path);
    }
  },

  getBlockRatings: async (setlistId: string, blocoId: string): Promise<BlockRatings> => {
    const path = `setlists/${setlistId}/blocos/${blocoId}/avaliacoes`;
    try {
      const snapshot = await getDocs(collection(db, path));
      const evals = snapshot.docs.map(doc => doc.data() as BlockEvaluation);
      if (evals.length === 0) return { execucao: 0, energia: 0, entrosamento: 0, geral: 0, totalVotos: 0 };
      const sum = evals.reduce((acc, curr) => ({
        execucao: acc.execucao + curr.execucao,
        energia: acc.energia + curr.energia,
        entrosamento: acc.entrosamento + curr.entrosamento,
      }), { execucao: 0, energia: 0, entrosamento: 0 });
      const count = evals.length;
      const avgExec = sum.execucao / count;
      const avgEnergia = sum.energia / count;
      const avgEntros = sum.entrosamento / count;
      const avgGeral = (avgExec + avgEnergia + avgEntros) / 3;
      return {
        execucao: Number(avgExec.toFixed(1)),
        energia: Number(avgEnergia.toFixed(1)),
        entrosamento: Number(avgEntros.toFixed(1)),
        geral: Number(avgGeral.toFixed(1)),
        totalVotos: count
      };
    } catch (error) {
      return { execucao: 0, energia: 0, entrosamento: 0, geral: 0, totalVotos: 0 };
    }
  },

  getBlockUserEvaluation: async (setlistId: string, blocoId: string): Promise<BlockEvaluation | null> => {
    if (!auth.currentUser) return null;
    const path = `setlists/${setlistId}/blocos/${blocoId}/avaliacoes/${auth.currentUser.uid}`;
    try {
      const snapshot = await getDoc(doc(db, path));
      return snapshot.exists() ? snapshot.data() as BlockEvaluation : null;
    } catch (error) { return null; }
  },

  // SubBlock Evaluations
  saveSubBlockEvaluation: async (setlistId: string, blocoId: string, subBlockSavedId: string, evaluation: Partial<BlockEvaluation>): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `setlists/${setlistId}/blocos/${blocoId}/bloquinhos/${subBlockSavedId}/avaliacoes/${user.uid}`;
    try {
      const docRef = doc(db, path);
      await runWithFirestoreRetry(() => setDoc(docRef, { 
        ...evaluation, 
        userId: user.uid,
        userName: user.displayName || "Usuário",
        userPhoto: user.photoURL || "",
        updatedAt: serverTimestamp() 
      }, { merge: true }));
    } catch (error) {
      throw handleFirestoreError(error, 'write', path);
    }
  },

  getSubBlockRatings: async (setlistId: string, blocoId: string, subBlockSavedId: string): Promise<BlockRatings> => {
    const path = `setlists/${setlistId}/blocos/${blocoId}/bloquinhos/${subBlockSavedId}/avaliacoes`;
    try {
      const snapshot = await getDocs(collection(db, path));
      const evals = snapshot.docs.map(doc => doc.data() as BlockEvaluation);
      if (evals.length === 0) return { execucao: 0, energia: 0, entrosamento: 0, geral: 0, totalVotos: 0 };
      const sum = evals.reduce((acc, curr) => ({
        execucao: acc.execucao + curr.execucao,
        energia: acc.energia + curr.energia,
        entrosamento: acc.entrosamento + curr.entrosamento,
      }), { execucao: 0, energia: 0, entrosamento: 0 });
      const count = evals.length;
      const avgExec = sum.execucao / count;
      const avgEnergia = sum.energia / count;
      const avgEntros = sum.entrosamento / count;
      const avgGeral = (avgExec + avgEnergia + avgEntros) / 3;
      return {
        execucao: Number(avgExec.toFixed(1)),
        energia: Number(avgEnergia.toFixed(1)),
        entrosamento: Number(avgEntros.toFixed(1)),
        geral: Number(avgGeral.toFixed(1)),
        totalVotos: count
      };
    } catch (error) {
      return { execucao: 0, energia: 0, entrosamento: 0, geral: 0, totalVotos: 0 };
    }
  },

  getSubBlockUserEvaluation: async (setlistId: string, blocoId: string, subBlockSavedId: string): Promise<BlockEvaluation | null> => {
    if (!auth.currentUser) return null;
    const path = `setlists/${setlistId}/blocos/${blocoId}/bloquinhos/${subBlockSavedId}/avaliacoes/${auth.currentUser.uid}`;
    try {
      const snapshot = await getDoc(doc(db, path));
      return snapshot.exists() ? snapshot.data() as BlockEvaluation : null;
    } catch (error) { return null; }
  },
  getSongs: async (groupId?: string): Promise<Song[]> => {
    if (!auth.currentUser) return [];
    const uid = auth.currentUser.uid;
    
    try {
      // Fetch full collection to prevent missing data due to field absence
      const snapshot = await runWithFirestoreRetry(() => getDocs(collection(db, 'musicas')));
      const results: Song[] = [];
      
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        const matchesGroup = groupId && (data.grupoId === groupId || data.groupId === groupId);
        const isOwner = data.ownerId === uid;
        const isLegacyGlobal = !data.grupoId && !data.groupId && !data.ownerId;

        if (matchesGroup || isOwner || isLegacyGlobal || !groupId) {
          results.push({ id: doc.id, ...data } as unknown as Song);
        }
      });
      
      // Sort in memory
      results.sort((a, b) => (a.title || "").localeCompare(b.title || ""));

      console.log(`[Diagnostic - Músicas] groupId: ${groupId}, results: ${results.length}`);
      return results;
    } catch (error) {
      console.error("Erro ao carregar músicas:", error);
      return [];
    }
  },

  createSong: async (song: Partial<Song>, groupId?: string): Promise<{ id: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `musicas`;
    try {
      const newDocRef = doc(collection(db, path));
      await runWithFirestoreRetry(() => setDoc(newDocRef, { 
        ...song, 
        created_at: new Date().toISOString(), 
        ownerId: user.uid,
        ...(groupId && { grupoId: groupId }) 
      }));
      return { id: newDocRef.id };
    } catch (error) {
      throw handleFirestoreError(error, 'create', path);
    }
  },

  updateSong: async (id: string, song: Partial<Song>, groupId?: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const path = `musicas/${id}`;
    try {
      const docRef = doc(db, 'musicas', id);
      await runWithFirestoreRetry(() => updateDoc(docRef, song));
    } catch (error) {
      throw handleFirestoreError(error, 'update', path);
    }
  },

  deleteSong: async (id: string, groupId?: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const path = `musicas/${id}`;
    try {
      const docRef = doc(db, 'musicas', id);
      await runWithFirestoreRetry(() => deleteDoc(docRef));
    } catch (error) {
      throw handleFirestoreError(error, 'delete', path);
    }
  },

  getSetlists: async (groupId?: string): Promise<Setlist[]> => {
    if (!auth.currentUser) return [];
    const uid = auth.currentUser.uid;
    
    try {
      // Fetch full collection
      const snapshot = await runWithFirestoreRetry(() => getDocs(collection(db, 'setlists')));
      const results: Setlist[] = [];
      
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        const matchesGroup = groupId && (data.grupoId === groupId || data.groupId === groupId);
        const isOwner = data.ownerId === uid;
        const isLegacyGlobal = !data.grupoId && !data.groupId && !data.ownerId;

        if (matchesGroup || isOwner || isLegacyGlobal || !groupId) {
          results.push({ id: doc.id, ...data } as unknown as Setlist);
        }
      });
      
      // Sort in memory
      results.sort((a, b) => {
        const dateA = new Date(b.created_at || 0);
        const dateB = new Date(a.created_at || 0);
        return dateB.getTime() - dateA.getTime();
      });

      console.log(`[Diagnostic - Setlists] groupId: ${groupId}, results: ${results.length}`);
      return results;
    } catch (error) {
      console.error("Erro ao carregar setlists:", error);
      return [];
    }
  },

  createSetlist: async (setlist: Partial<Setlist>, groupId?: string): Promise<{ id: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `setlists`;
    try {
      const newDocRef = doc(collection(db, path));
      await runWithFirestoreRetry(() => setDoc(newDocRef, { 
        ...setlist, 
        created_at: new Date().toISOString(), 
        ownerId: user.uid,
        userName: user.displayName || "Usuário",
        ...(groupId && { grupoId: groupId })
      }));
      return { id: newDocRef.id };
    } catch (error) {
      throw handleFirestoreError(error, 'create', path);
    }
  },

  updateSetlist: async (id: string, setlist: Partial<Setlist>, groupId?: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    
    try {
      const docRef = doc(db, "setlists", id);
      await runWithFirestoreRetry(() => updateDoc(docRef, setlist));
    } catch (error) {
      throw handleFirestoreError(error, 'update', `setlists/${id}`);
    }
  },

  deleteSetlist: async (id: string, groupId?: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    try {
      await runWithFirestoreRetry(() => deleteDoc(doc(db, "setlists", id)));
    } catch (error) {
      throw handleFirestoreError(error, 'delete', `setlists/${id}`);
    }
  },

  // Rehearsals (Ensaios)
  getEnsaios: async (groupId: string): Promise<Ensaio[]> => {
    if (!auth.currentUser) return [];
    try {
      const q = query(
        collection(db, `grupos/${groupId}/ensaios`), 
        orderBy('date', 'asc')
      );
      const snapshot = await runWithFirestoreRetry(() => getDocs(q));
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Ensaio));
      return docs;
    } catch (error) {
      console.warn("Aviso ao carregar ensaios (pode estar offline):", error);
      return [];
    }
  },

  createEnsaio: async (groupId: string, ensaio: Partial<Ensaio>): Promise<{ id: string }> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    const path = `grupos/${groupId}/ensaios`;
    try {
      const newDocRef = doc(collection(db, path));
      const data = {
        ...ensaio,
        groupId,
        ownerId: user.uid,
        created_at: new Date().toISOString()
      };
      await runWithFirestoreRetry(() => setDoc(newDocRef, data));
      return { id: newDocRef.id };
    } catch (error) {
      throw handleFirestoreError(error, 'create', path);
    }
  },

  updateEnsaio: async (groupId: string, id: string, ensaio: Partial<Ensaio>): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const path = `grupos/${groupId}/ensaios/${id}`;
    try {
      const docRef = doc(db, path);
      await runWithFirestoreRetry(() => updateDoc(docRef, ensaio));
    } catch (error) {
      throw handleFirestoreError(error, 'update', path);
    }
  },

  deleteEnsaio: async (groupId: string, id: string): Promise<void> => {
    if (!auth.currentUser) throw new Error("Not authenticated");
    const path = `grupos/${groupId}/ensaios/${id}`;
    try {
      await runWithFirestoreRetry(() => deleteDoc(doc(db, path)));
    } catch (error) {
      throw handleFirestoreError(error, 'delete', path);
    }
  },

  migrateLegacyDataToGroup: async (groupId: string): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Not authenticated");
    console.log(`[Migration] Starting migration to group: ${groupId}`);
    
    const batch = writeBatch(db);
    let count = 0;

    // 1. Migrar músicas sem grupoId
    const songsSnap = await getDocs(collection(db, 'musicas'));
    songsSnap.docs.forEach(doc => {
      const data = doc.data();
      if (!data.grupoId) {
        if (data.groupId) {
          batch.update(doc.ref, { grupoId: data.groupId });
          count++;
        } else if (!data.ownerId || data.ownerId === user.uid) {
          // If no owner or current user is owner, migrate to group
          batch.update(doc.ref, { grupoId: groupId });
          count++;
        }
      }
    });

    // 2. Migrar setlists sem grupoId
    const setlistsSnap = await getDocs(collection(db, 'setlists'));
    setlistsSnap.docs.forEach(doc => {
      const data = doc.data();
      if (!data.grupoId) {
        if (data.groupId) {
          batch.update(doc.ref, { grupoId: data.groupId });
          count++;
        } else if (!data.ownerId || data.ownerId === user.uid) {
          batch.update(doc.ref, { grupoId: groupId });
          count++;
        }
      }
    });

    // 3. Migrar sub-blocos sem grupoId
    const subBlocksSnap = await getDocs(collection(db, 'bloquinhosSalvos'));
    subBlocksSnap.docs.forEach(doc => {
      const data = doc.data();
      if (!data.grupoId) {
        if (data.groupId) {
          batch.update(doc.ref, { grupoId: data.groupId });
          count++;
        } else if (!data.criadoPor || data.criadoPor === user.uid) {
          batch.update(doc.ref, { grupoId: groupId });
          count++;
        }
      }
    });

    if (count > 0) {
      await runWithFirestoreRetry(() => batch.commit());
      console.log(`[Migration] Finished. ${count} documents updated.`);
    } else {
      console.log(`[Migration] No documents found to migrate.`);
    }
  },

  getMembro: async (grupoId: string, userId: string): Promise<Membro | null> => {
    try {
      const docRef = doc(db, `grupos/${grupoId}/membros/${userId}`);
      const snapshot = await getDoc(docRef);
      if (!snapshot.exists()) return null;
      let data = snapshot.data() as Membro;
      const res = await enrichWithUserProfile([data]);
      return res[0];
    } catch (error) {
      return null;
    }
  },

  getSolicitacao: async (grupoId: string, userId: string): Promise<Solicitacao | null> => {
    try {
      // solicitacaoId is userId_groupId
      const docRef = doc(db, 'solicitacoes', `${userId}_${grupoId}`);
      const snapshot = await getDoc(docRef);
      if (!snapshot.exists()) return null;
      let data = snapshot.data() as Solicitacao;
      const res = await enrichWithUserProfile([data]);
      return res[0];
    } catch (error) {
      return null;
    }
  },

  sairGrupo: async (grupoId: string, userId: string): Promise<void> => {
    const batch = writeBatch(db);
    const membroRef = doc(db, `grupos/${grupoId}/membros/${userId}`);
    const userRef = doc(db, 'users', userId);
    const grupoRef = doc(db, 'grupos', grupoId);

    batch.delete(membroRef);
    batch.update(grupoRef, { totalMembros: increment(-1) });
    batch.set(userRef, {
      gruposIds: arrayRemove(grupoId)
    }, { merge: true });

    try {
      await runWithFirestoreRetry(() => batch.commit());
    } catch (error) {
      throw handleFirestoreError(error, 'write', 'sair_grupo');
    }
  },

  subscribeToUserProfile: (userId: string, callback: (profile: UserProfile | null) => void) => {
    const docRef = doc(db, 'users', userId);
    return onSnapshot(docRef, (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.data() as UserProfile);
      } else {
        callback(null);
      }
    });
  }
};
