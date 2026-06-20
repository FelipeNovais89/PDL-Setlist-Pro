import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import { User as UserIcon, X, Upload, ImageIcon } from 'lucide-react';
import { User } from 'firebase/auth';
import { UserProfile } from '../types';
import { toast } from 'react-hot-toast';
import { ImageCropper } from './ImageCropper';
import { AnimatePresence } from 'motion/react';

interface UserProfileModalProps {
  user: User;
  userProfile: UserProfile | null;
  onClose: () => void;
  onSave: (displayName: string, photoURL: string) => Promise<void>;
}

export function UserProfileModal({ user, userProfile, onClose, onSave }: UserProfileModalProps) {
  const [displayName, setDisplayName] = useState(userProfile?.customDisplayName || user.displayName || "");
  const [photoURL, setPhotoURL] = useState(userProfile?.customPhotoURL || user.photoURL || "");
  
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        toast.error("A imagem deve ter no máximo 5MB");
        return;
      }
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setImageSrc(reader.result?.toString() || null);
        setShowCropper(true);
      });
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = (croppedBlob: Blob) => {
    // Generate base64 from blob
    const reader = new FileReader();
    reader.onloadend = () => {
      setPhotoURL(reader.result as string);
      setShowCropper(false);
      setImageSrc(null);
    };
    reader.readAsDataURL(croppedBlob);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName && !photoURL) return;
    setIsSaving(true);
    try {
      await onSave(displayName, photoURL);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestore = () => {
    if (fileInputRef.current) fileInputRef.current.value = "";
    setImageSrc(null);
    setShowCropper(false);
    setDisplayName(userProfile?.customDisplayName || user.displayName || "");
    setPhotoURL(userProfile?.customPhotoURL || user.photoURL || "");
  };

  return (
    <>
      <div 
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
        >
          <div className="p-6 border-b border-slate-800 flex justify-between items-center bg-slate-900/50 flex-shrink-0">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <UserIcon className="text-yellow-500" />
              Editar Perfil
            </h2>
            <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
              <X size={24} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
            <div className="flex flex-col items-center gap-6">
              <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                <img 
                  src={photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'User')}&background=random`} 
                  alt="Preview" 
                  className="w-32 h-32 rounded-full border-4 border-slate-800 object-cover bg-slate-800 group-hover:opacity-50 transition-opacity"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'User')}&background=random`;
                  }}
                />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-black/40">
                  <Upload className="text-white drop-shadow-md" size={32} />
                </div>
              </div>
              <input 
                type="file" 
                accept="image/*" 
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden" 
              />
              <div className="flex flex-col items-center">
                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-medium transition-colors"
                >
                  <ImageIcon size={16} className="text-yellow-500" /> Alterar Foto
                </button>
                <span className="text-xs text-slate-500 mt-2">Formatos suportados: JPG, PNG, WEBP</span>
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-800/50">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">Nome de Usuário</label>
                <input 
                  type="text" 
                  required
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-yellow-500 font-bold"
                  placeholder={user.displayName || "Seu nome"}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-6 border-t border-slate-800">
              <button 
                type="button" 
                onClick={handleRestore}
                className="px-4 py-2 hover:bg-slate-800 rounded-xl font-bold transition-all text-sm text-slate-300"
              >
                Restaurar
              </button>
              <button 
                type="submit"
                disabled={isSaving}
                className="px-6 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 rounded-xl font-bold transition-all disabled:opacity-50 flex items-center justify-center min-w-[120px]"
              >
                {isSaving ? (
                  <span className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></span>
                ) : (
                  "Salvar Perfil"
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>

      <AnimatePresence>
        {showCropper && imageSrc && (
          <ImageCropper 
            image={imageSrc}
            onCropComplete={handleCropComplete}
            onCancel={() => {
              setShowCropper(false);
              setImageSrc(null);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}
