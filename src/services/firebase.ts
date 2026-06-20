import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
}, (firebaseConfig as any).firestoreDatabaseId || '(default)');
export const auth = getAuth(app);
export const storage = getStorage(app);

export const handleFirestoreError = (error: any, operationType: string, path: string | null = null) => {
  const authInfo = {
    userId: auth.currentUser?.uid || 'anonymous',
    email: auth.currentUser?.email || 'N/A',
    emailVerified: auth.currentUser?.emailVerified || false,
    isAnonymous: auth.currentUser?.isAnonymous || false,
    providerInfo: auth.currentUser?.providerData.map(p => ({
      providerId: p.providerId,
      displayName: p.displayName || 'N/A',
      email: p.email || 'N/A'
    })) || []
  };

  const errorInfo = {
    error: error?.message || String(error),
    operationType,
    path,
    authInfo
  };

  console.error("Firestore Error Info:", JSON.stringify(errorInfo, null, 2));
  
  if (error?.message?.includes('Missing or insufficient permissions')) {
    throw new Error(JSON.stringify(errorInfo));
  }
  
  return errorInfo;
};

export async function runWithFirestoreRetry<T>(
  fn: () => Promise<T>, 
  maxRetries = 5, 
  initialDelay = 3000
): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      const message = (error?.message || "").toUpperCase();
      const code = error?.code;
      
      const isRetryable = 
        code === 'resource-exhausted' ||
        code === 'unavailable' ||
        message.includes('RESOURCE-EXHAUSTED') ||
        message.includes('UNAVAILABLE') ||
        message.includes('DEADLINE_EXCEEDED') ||
        message.includes('BANDWIDTH FOR WRITES') ||
        message.includes('OFFLINE') ||
        message.includes('QUOTA EXCEEDED');

      if (isRetryable && attempt < maxRetries) {
        // Use a slightly larger base for exponential backoff to handle bandwidth limits better
        const delay = initialDelay * Math.pow(2.5, attempt) + Math.random() * 1000;
        console.warn(`Firestore Retryable Error (${code || 'N/A'}). Retrying in ${Math.round(delay)}ms... (Attempt ${attempt + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

// CRITICAL CONSTRAINT: Validate connection to Firestore
async function testConnection() {
  try {
    // Attempt to touch the server to verify connectivity
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Firestore connection verified successfully.");
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Firestore Error: Could not reach backend. Please check your Firebase configuration or internet connection.");
    } else {
      console.error("Firestore connection attempt failed:", error);
    }
  }
}

testConnection();
