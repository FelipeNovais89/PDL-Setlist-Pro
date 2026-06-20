export interface Song {
  id: string;
  title: string;
  artist: string;
  content: string;
  content_simplificada?: string;
  original_key: string;
  bpm?: string;
  duration?: string;
  created_at?: string;
  dataProximoLembrete?: any;
  frequenciaLembrete?: "diario" | "semanal" | "mensal" | "bimestral";
  medianaHistorica?: number;
}

export interface SongHistoryRecord {
  id?: string;
  userId: string;
  userName: string;
  data: any;
  conhecimento: number;
  ensaio: number;
  show?: number;
  mediaGeral: number;
  comentario: string;
}

export interface Setlist {
  id: string;
  name: string;
  date: string;
  song_ids: string[];
  blocks?: Block[];
  created_at?: string;
  ownerId?: string;
  groupId?: string;
  location?: string;
  startTime?: string;
  endTime?: string;
  venueName?: string;
}

export interface Ensaio {
  id: string;
  groupId: string;
  title: string;
  description?: string;
  date: string;
  location?: string;
  startTime?: string;
  endTime?: string;
  venueName?: string;
  created_at?: string;
  ownerId?: string;
}

export type AgendaEvent = 
  | { type: 'setlist'; data: Setlist }
  | { type: 'ensaio'; data: Ensaio };

export interface SetlistItem {
  type: "music" | "pause";
  id?: string;
  tempId?: string;
  title?: string;
  artist?: string;
  tom?: string;
  tom_original?: string;
  bpm?: string;
  bpm_original?: string;
  duration?: string;
  content?: string;
  content_simplificada?: string;
  label?: string;
  obs?: string;
  introducao?: string;
  preparacao?: string;
  use_simplificada?: boolean;
  viewMode?: 'cifras' | 'letras';
  subBlockSavedId?: string;
  snapshotMusicas?: {
    musicaId: string;
    titulo: string;
    artista: string;
    tom: string;
    bpm: number;
    duracao: string;
  }[];
}

export interface Block {
  name: string;
  items: SetlistItem[];
  interval?: string;
}

export interface SavedSubBlock {
  id: string;
  nome?: string;
  musicas: {
    musicaId: string;
    titulo: string;
    artista: string;
    tom: string;
    bpm: number;
    duracao: string;
  }[];
  totalMusicas: number;
  duracaoTotal: string;
  criadoPor: string;
  criadoEm: any;
  atualizadoEm: any;
}

export interface Evaluation {
  userId: string;
  userName: string;
  userPhoto: string;
  conhecimento: number;
  ensaio: number;
  show: number;
  comentarioConhecimento: string;
  comentarioEnsaio: string;
  comentarioShow: string;
  updatedAt: any;
}

export interface SongRatings {
  conhecimento: number;
  ensaio: number;
  show: number;
  geral: number;
  totalVotos: number;
  lastShowRating?: number;
}

export interface BlockEvaluation {
  userId: string;
  userName: string;
  userPhoto: string;
  execucao: number;
  energia: number;
  entrosamento: number;
  comentario: string;
  updatedAt: any;
}

export interface BlockRatings {
  execucao: number;
  energia: number;
  entrosamento: number;
  geral: number;
  totalVotos: number;
}

export type Note = "C" | "C#" | "Db" | "D" | "D#" | "Eb" | "E" | "F" | "F#" | "Gb" | "G" | "G#" | "Ab" | "A" | "A#" | "Bb" | "B";

export interface Grupo {
  id: string;
  nome: string;
  estilos: string[];
  descricao?: string;
  logoUrl?: string;
  tema: {
    darkPrimaria: string;
    darkDestaque: string;
    lightPrimaria: string;
    lightDestaque: string;
  };
  admins: string[];
  criadoPor: string;
  criadoEm: any;
  totalMembros: number;
  migracaoGrupoFeita?: boolean;
}

export interface Membro {
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto: string;
  papel: 'adm' | 'membro' | 'editor' | 'visualizador' | 'convidado';
  acesso: 'ilimitado' | 'temporario';
  expiracaoAcesso: any | null;
  aprovadoPor: string;
  entradoEm: any;
}

export interface Solicitacao {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto: string;
  grupoId: string;
  grupoNome: string;
  grupoAdmins?: string[];
  status: 'pendente' | 'aprovado' | 'rejeitado';
  criadoEm: any;
  atualizadoEm: any;
}

export interface UserProfile {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  customDisplayName?: string;
  customPhotoURL?: string;
  gruposIds: string[];
}
