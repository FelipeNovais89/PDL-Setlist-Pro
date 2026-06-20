import { GoogleGenAI } from "@google/genai";

const getAI = (customKey?: string) => {
  const key = customKey || process.env.GEMINI_API_KEY || "";
  return new GoogleGenAI({ apiKey: key });
};

async function executeWithRetry<T>(fn: () => Promise<T>, maxRetries = 6, initialDelay = 3000): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      
      // Extract status code from error
      const status = error?.status || error?.response?.status || error?.code;
      const message = (error?.message || "").toUpperCase();
      
      const isRetryable = 
        status === 503 || 
        status === 429 || 
        message.includes("503") || 
        message.includes("429") ||
        message.includes("UNAVAILABLE") ||
        message.includes("HIGH DEMAND") ||
        message.includes("DEADLINE_EXCEEDED") ||
        message.includes("SERVICE UNAVAILABLE");

      if (isRetryable && attempt < maxRetries) {
        // Exponential backoff: 3s, 6s, 12s, 24s, 48s... plus a bit of jitter
        const delay = initialDelay * Math.pow(2, attempt) + Math.random() * 1000;
        console.warn(`Gemini API error (Status: ${status}). Retrying in ${Math.round(delay)}ms... (Attempt ${attempt + 1}/${maxRetries})`);
        
        // If it's a "high demand" error, wait a bit longer on the first retry
        const finalDelay = (message.includes("HIGH DEMAND") && attempt === 0) ? delay + 2000 : delay;
        
        await new Promise(resolve => setTimeout(resolve, finalDelay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export const gemini = {
  generateChords: async (title: string, artist?: string, modelName: string = "gemini-1.5-flash", customKey?: string): Promise<string> => {
    return executeWithRetry(async () => {
      const ai = getAI(customKey);
      const prompt = `Gere a letra com cifras para a música "${title}"${artist ? ` do artista "${artist}"` : ""}. 
      Use o formato padrão de cifras (acordes acima da letra). 
      Retorne apenas o conteúdo da música, sem introduções ou explicações.
      Use o marcador '|' no início de cada linha que contenha apenas acordes.
      Use o marcador 'T|' no início de cada linha que contenha tablaturas de solo (apresentadas como números).
      É EXTREMAMENTE IMPORTANTE manter o espaçamento exato entre os acordes usando espaços em branco, para que eles fiquem perfeitamente alinhados com as sílabas corretas da letra abaixo deles.`;

      const response = await ai.models.generateContent({
        model: modelName.includes("/") ? modelName : `models/${modelName}`,
        contents: prompt
      });
      return response.text || "";
    });
  },
  
  analyzeSong: async (content: string, modelName: string = "gemini-1.5-flash", customKey?: string): Promise<{ original_key: string }> => {
    return executeWithRetry(async () => {
      const ai = getAI(customKey);
      const prompt = `Analise o seguinte conteúdo de música (letra e cifras) e identifique o tom original.
      Retorne apenas o tom (ex: "C", "Am", "G#m").
      
      Conteúdo:
      ${content}`;

      const response = await ai.models.generateContent({
        model: modelName.includes("/") ? modelName : `models/${modelName}`,
        contents: prompt
      });
      return { original_key: response.text?.trim() || "C" };
    });
  },

  testModel: async (modelName: string, customKey?: string): Promise<boolean> => {
    return executeWithRetry(async () => {
      const ai = getAI(customKey);
      const prompt = "Responda apenas 'OK' para confirmar que você está funcionando.";
      
      const response = await ai.models.generateContent({
        model: modelName.includes("/") ? modelName : `models/${modelName}`,
        contents: prompt
      });
      return !!response.text;
    });
  },

  extractCifraFromImage: async (
    base64Data: string, 
    mimeType: string, 
    modelName: string, 
    context: { title?: string; artist?: string },
    customKey?: string
  ): Promise<any> => {
    return executeWithRetry(async () => {
      const ai = getAI(customKey);
      const hasTitleOrArtist = !!context.title || !!context.artist;
      const metadataContext = hasTitleOrArtist 
        ? `O nome da música e o artista já são conhecidos: "${context.title}" por "${context.artist}". Foque apenas na extração precisa da cifra.` 
        : "Use a ferramenta de busca no Google (googleSearch) para pesquisar trechos da letra da música na internet e descobrir ou confirmar com precisão o nome da música e o artista corretos.";

      const prompt = `Você é um assistente musical. Analise a imagem da cifra e extraia o texto. ${metadataContext} 
      Retorne APENAS um objeto JSON válido com as seguintes chaves: 
      'cifra' (string contendo a cifra transcrita, usando o marcador '|' no início de cada linha de acordes e o marcador 'T|' no início de cada linha de tablatura com números de solo, mantendo o espaçamento exato. NÃO inclua o nome da música ou artista aqui), 
      'tomSugerido' (string com o tom da música, ex: 'C', 'F#m', 'Bb'), 
      'motivoTom' (string com uma breve explicação de por que esse é o tom), 
      'titulo' (string com o nome correto da música, verificado na internet), 
      'artista' (string com o nome correto do artista, verificado na internet). 
      Não retorne nada além do JSON.`;

      const response = await ai.models.generateContent({
        model: modelName.includes("/") ? modelName : `models/${modelName}`,
        contents: [
          prompt,
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType
            }
          }
        ],
        config: {
          tools: [{ googleSearch: {} }],
        }
      });

      const text = response.text || "";
      try {
        const cleanedText = text.replace(/```json\n/g, "").replace(/```[a-z]*\n/g, "").replace(/```/g, "").trim();
        return JSON.parse(cleanedText);
      } catch (parseError) {
        console.warn("Gemini returned invalid JSON, failing back to raw text:", text);
        return { cifra: text };
      }
    });
  }
};
