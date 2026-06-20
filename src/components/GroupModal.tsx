import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, X, Camera, Save, Image as ImageIcon } from 'lucide-react';
import { Grupo } from '../types';
import { api } from '../services/api';
import { toast } from 'react-hot-toast';
import { ImageCropper } from './ImageCropper';
import { ColorPickerModal } from './ColorPickerModal';
import { storage } from '../services/firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getInitials } from '../lib/utils';

const ESTILOS_MUSICAIS = ["Pagode", "Samba", "Forró", "Axé", "MPB", "Sertanejo", "Funk", "Rock", "Pop", "Gospel", "Outros"];

interface GroupModalProps {
  grupo?: Grupo; // If provided, it's edit mode
  onClose: () => void;
  onSuccess: (g: Grupo) => void;
}

export function GroupModal({ grupo, onClose, onSuccess }: GroupModalProps) {
  const isEdit = !!grupo;
  const [nome, setNome] = useState(grupo?.nome || "");
  const [estilos, setEstilos] = useState<string[]>(grupo?.estilos || []);
  const [descricao, setDescricao] = useState(grupo?.descricao || "");
  const [logoUrl, setLogoUrl] = useState(grupo?.logoUrl || "");
  const [colorStep, setColorStep] = useState(false);
  const [tema, setTema] = useState(grupo?.tema || {
    darkPrimaria: "#0F172A",
    darkDestaque: "#EAB308",
    lightPrimaria: "#FFFFFF",
    lightDestaque: "#EAB308"
  });
  const [isSaving, setIsSaving] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [showMobileOptions, setShowMobileOptions] = useState(false);
  const [activeColorPicker, setActiveColorPicker] = useState<keyof typeof tema | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  const handleLogoClick = () => {
    if (isMobile) {
      setShowMobileOptions(true);
    } else {
      fileInputRef.current?.click();
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setShowMobileOptions(false); // Ensure it closes immediately when selection is made
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setSelectedImage(reader.result as string);
        setShowCropper(true);
      };
      reader.readAsDataURL(file);
    }
    // Reset inputs so the same file can be selected again if needed
    e.target.value = '';
  };

  const handleManualUpload = (type: 'camera' | 'gallery') => {
    setShowMobileOptions(false);
    if (type === 'camera') {
      cameraInputRef.current?.click();
    } else {
      fileInputRef.current?.click();
    }
  };

  const uploadLogo = async (groupId: string): Promise<string | null> => {
    if (!croppedBlob) return logoUrl;
    try {
      const storageRef = ref(storage, `grupos/${groupId}/logo.jpg`);
      await uploadBytes(storageRef, croppedBlob);
      return await getDownloadURL(storageRef);
    } catch (error) {
      console.error("Error uploading logo:", error);
      toast.error("Erro ao subir logo");
      return logoUrl;
    }
  };

  const toggleEstilo = (estilo: string) => {
    setEstilos(prev => prev.includes(estilo) ? prev.filter(s => s !== estilo) : [...prev, estilo]);
  };

  const handleSave = async () => {
    if (!nome || estilos.length === 0) {
      toast.error("Nome e Estilo são obrigatórios");
      return;
    }
    setIsSaving(true);
    try {
      let finalLogoUrl = logoUrl;
      const tempId = grupo?.id || `new_${Date.now()}`;
      
      if (croppedBlob) {
        finalLogoUrl = await uploadLogo(tempId) || logoUrl;
      }

      if (isEdit && grupo) {
        await api.updateGrupo(grupo.id, {
          nome,
          estilos,
          descricao,
          logoUrl: finalLogoUrl,
          tema
        });
        toast.success("Grupo atualizado com sucesso!");
        const all = await api.getGrupos();
        const updated = all.find(x => x.id === grupo.id);
        if (updated) onSuccess(updated);
      } else {
        const g = await api.createGrupo({
          nome,
          estilos,
          descricao,
          logoUrl: finalLogoUrl,
          tema
        });
        
        // If it was a new group and we uploaded with tempId, we might want to move it or just let it be.
        // Actually the prompt says grupos/{grupoId}/logo.jpg. 
        // If we don't have groupId yet, we can use the one returned by createGrupo.
        if (croppedBlob) {
           const permanentLogoUrl = await uploadLogo(g.id);
           if (permanentLogoUrl) {
             await api.updateGrupo(g.id, { logoUrl: permanentLogoUrl });
           }
        }

        toast.success("Grupo criado com sucesso!");
        const all = await api.getGrupos();
        const created = all.find(x => x.id === g.id);
        if (created) onSuccess(created);
      }
    } catch (error) {
      toast.error(isEdit ? "Erro ao atualizar grupo" : "Erro ao criar grupo");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md" onClick={onClose}>
      <motion.div 
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 50 }}
        onClick={e => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 w-full max-w-xl rounded-[1.5rem] md:rounded-[3rem] overflow-hidden flex flex-col shadow-2xl relative"
      >
        <div className="p-5 md:p-8 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-xl md:text-2xl font-black tracking-tight text-white flex items-center gap-3">
            {isEdit ? <Save className="text-yellow-500" /> : <Plus className="text-yellow-500" />} {isEdit ? 'EDITAR GRUPO' : 'CRIAR GRUPO'}
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-xl md:rounded-2xl text-slate-500 transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="p-5 md:p-8 space-y-6 md:space-y-8 max-h-[70vh] overflow-auto custom-scrollbar">
          {!colorStep ? (
            <>
              <div className="space-y-4">
                <div 
                  onClick={handleLogoClick}
                  className="w-24 h-24 md:w-32 md:h-32 bg-slate-800 rounded-2xl md:rounded-3xl mx-auto border-2 border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-500 hover:border-yellow-500/50 hover:text-yellow-500 transition-all cursor-pointer relative overflow-hidden group/logo"
                >
                  {(croppedBlob || logoUrl) ? (
                    <img src={croppedBlob ? URL.createObjectURL(croppedBlob) : logoUrl} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center">
                      {nome ? (
                        <span className="text-2xl md:text-4xl font-black text-slate-600 group-hover:text-yellow-500 transition-colors">{getInitials(nome)}</span>
                      ) : (
                        <>
                          <Camera size={isMobile ? 24 : 32} />
                          <span className="text-[8px] md:text-[10px] font-bold mt-1 md:mt-2 uppercase tracking-widest">Logo / Foto</span>
                        </>
                      )}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover/logo:opacity-100 flex flex-col items-center justify-center transition-opacity">
                    <Camera size={24} className="text-white mb-1" />
                    <span className="text-[8px] font-black uppercase text-white tracking-widest">Alterar</span>
                  </div>
                  <input 
                    type="file" 
                    ref={fileInputRef}
                    accept="image/*"
                    onChange={onFileChange}
                    className="hidden"
                  />
                  <input 
                    type="file" 
                    ref={cameraInputRef}
                    accept="image/*"
                    capture="environment"
                    onChange={onFileChange}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Mobile Options Popup */}
              <AnimatePresence>
                {showMobileOptions && (
                  <div className="fixed inset-0 z-[750] flex items-end justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowMobileOptions(false)}>
                    <motion.div 
                      initial={{ y: "100%" }}
                      animate={{ y: 0 }}
                      exit={{ y: "100%" }}
                      onClick={e => e.stopPropagation()}
                      className="bg-slate-900 w-full max-w-sm rounded-[2rem] overflow-hidden p-6 space-y-3"
                    >
                      <button 
                        onClick={() => handleManualUpload('camera')}
                        className="w-full py-5 bg-slate-800 hover:bg-slate-700 text-white rounded-2xl font-bold flex items-center justify-center gap-3 transition-all"
                      >
                        <Camera size={20} className="text-yellow-500" /> Tirar foto
                      </button>
                      <button 
                        onClick={() => handleManualUpload('gallery')}
                        className="w-full py-5 bg-slate-800 hover:bg-slate-700 text-white rounded-2xl font-bold flex items-center justify-center gap-3 transition-all"
                      >
                        <ImageIcon size={20} className="text-yellow-500" /> Escolher da galeria
                      </button>
                      <button 
                        onClick={() => setShowMobileOptions(false)}
                        className="w-full py-5 text-slate-500 font-bold hover:text-slate-300 transition-all"
                      >
                        Cancelar
                      </button>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Cropper Modal */}
              <AnimatePresence>
                {showCropper && selectedImage && (
                  <ImageCropper 
                    image={selectedImage}
                    onCropComplete={(blob) => {
                      setCroppedBlob(blob);
                      setShowCropper(false);
                      setSelectedImage(null);
                    }}
                    onCancel={() => {
                      setShowCropper(false);
                      setSelectedImage(null);
                    }}
                  />
                )}
              </AnimatePresence>

              <div className="space-y-2">
                <label className="text-[9px] md:text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 px-1">Nome do Grupo *</label>
                <input 
                  type="text" 
                  value={nome}
                  onChange={e => setNome(e.target.value)}
                  placeholder="Ex: Grupo Pagode do Vale"
                  className="w-full bg-slate-800 border-2 border-slate-700 h-12 md:h-14 px-5 md:px-6 rounded-xl md:rounded-2xl focus:outline-none focus:ring-4 focus:ring-yellow-500/20 focus:border-yellow-500 text-base md:text-lg font-bold transition-all placeholder:text-slate-600"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[9px] md:text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 px-1">Estilos Musicais *</label>
                <div className="flex flex-wrap gap-2">
                  {ESTILOS_MUSICAIS.map(s => {
                    const active = estilos.includes(s);
                    return (
                      <button 
                        key={s}
                        onClick={() => toggleEstilo(s)}
                        className={`px-3 md:px-4 py-1.5 md:py-2 rounded-xl text-[10px] md:text-xs font-bold transition-all border-2 ${
                          active ? 'bg-yellow-500 text-slate-950 border-yellow-500 shadow-lg shadow-yellow-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[9px] md:text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 px-1">Descrição (Opcional)</label>
                <textarea 
                  value={descricao}
                  onChange={e => setDescricao(e.target.value)}
                  placeholder="Fale um pouco sobre o grupo..."
                  className="w-full bg-slate-800 border-2 border-slate-700 p-4 md:p-6 rounded-xl md:rounded-2xl focus:outline-none focus:ring-4 focus:ring-yellow-500/20 focus:border-yellow-500 text-sm md:text-base font-medium transition-all min-h-[80px] md:min-h-[100px] placeholder:text-slate-600"
                />
              </div>
            </>
          ) : (
            <div className="space-y-6 md:space-y-10">
              <div className="grid grid-cols-2 gap-4 md:gap-8">
                {/* Mode switch logic: Light then Dark as requested */}
                <div className="space-y-4">
                  <h4 className="text-[10px] md:text-xs font-black uppercase tracking-widest text-slate-400">Light Mode</h4>
                  <div className="space-y-3 md:space-y-4">
                    {(['lightPrimaria', 'lightDestaque'] as const).map(field => (
                      <div key={field} className="flex items-center gap-2 md:gap-3">
                        <button 
                          onClick={() => setActiveColorPicker(field)}
                          style={{ backgroundColor: tema[field] }} 
                          className="w-10 h-10 md:w-12 md:h-12 rounded-xl bg-transparent border-2 border-slate-700 shadow-lg hover:border-yellow-500 transition-all shrink-0" 
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-[8px] md:text-[10px] font-bold text-slate-500 uppercase">{field === 'lightPrimaria' ? 'Primária' : 'Destaque'}</span>
                          <span className="text-[10px] md:text-sm font-mono truncate">{tema[field]}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-[10px] md:text-xs font-black uppercase tracking-widest text-slate-400">Dark Mode</h4>
                  <div className="space-y-3 md:space-y-4">
                    {(['darkPrimaria', 'darkDestaque'] as const).map(field => (
                      <div key={field} className="flex items-center gap-2 md:gap-3">
                        <button 
                          onClick={() => setActiveColorPicker(field)}
                          style={{ backgroundColor: tema[field] }} 
                          className="w-10 h-10 md:w-12 md:h-12 rounded-xl bg-transparent border-2 border-slate-700 shadow-lg hover:border-yellow-500 transition-all shrink-0" 
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-[8px] md:text-[10px] font-bold text-slate-500 uppercase">{field === 'darkPrimaria' ? 'Primária' : 'Destaque'}</span>
                          <span className="text-[10px] md:text-sm font-mono truncate">{tema[field]}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 md:p-6 bg-slate-800 rounded-2xl md:rounded-3xl space-y-3 md:space-y-4">
                <h4 className="text-[10px] md:text-xs font-black uppercase tracking-widest text-slate-500 px-1">Preview Visual</h4>
                <div className="grid grid-cols-2 gap-3 md:gap-4">
                  <div style={{ backgroundColor: tema.lightPrimaria }} className="h-20 md:h-24 rounded-xl md:rounded-2xl border border-slate-100 flex items-center justify-center p-3 md:p-4">
                    <div style={{ backgroundColor: tema.lightDestaque }} className="w-full h-3 md:h-4 rounded-full opacity-50" />
                  </div>
                  <div style={{ backgroundColor: tema.darkPrimaria }} className="h-20 md:h-24 rounded-xl md:rounded-2xl border border-slate-700 flex items-center justify-center p-3 md:p-4">
                    <div style={{ backgroundColor: tema.darkDestaque }} className="w-full h-3 md:h-4 rounded-full opacity-50" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="p-5 md:p-8 bg-slate-900 border-t border-slate-800 flex gap-3 md:gap-4">
          {!colorStep ? (
            <button 
              onClick={() => setColorStep(true)}
              className="flex-1 py-3.5 md:py-5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl md:rounded-[1.5rem] font-black text-sm md:text-lg transition-all"
            >
              PRÓXIMO: TEMA
            </button>
          ) : (
            <>
              <button 
                onClick={() => setColorStep(false)}
                className="w-12 md:w-20 py-3.5 md:py-5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl md:rounded-[1.5rem] font-black flex items-center justify-center transition-all"
              >
                {'<'}
              </button>
              <button 
                onClick={handleSave}
                disabled={isSaving}
                className="flex-1 py-3.5 md:py-5 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl md:rounded-[1.5rem] font-black text-sm md:text-lg transition-all disabled:opacity-50"
              >
                {isSaving ? (isEdit ? 'SALVANDO...' : 'CRIANDO...') : (isEdit ? 'SALVAR ALTERAÇÕES' : 'FINALIZAR CRIAÇÃO')}
              </button>
            </>
          )}
        </div>

        <AnimatePresence>
          {activeColorPicker && (
            <ColorPickerModal 
              initialColor={tema[activeColorPicker]}
              onCancel={() => setActiveColorPicker(null)}
              onConfirm={(newColor) => {
                setTema({ ...tema, [activeColorPicker]: newColor });
                setActiveColorPicker(null);
              }}
            />
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
