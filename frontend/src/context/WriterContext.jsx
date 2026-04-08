/**
 * WriterContext — global active writer state
 * Persists selection to localStorage so it survives page refreshes.
 */
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';

const API = '/api';
const LS_KEY = 'smartwrite_active_writer_id';

const WriterContext = createContext(null);

export function WriterProvider({ children }) {
  const [writers, setWriters]           = useState([]);
  const [activeWriterId, setActiveWriterId] = useState(() => localStorage.getItem(LS_KEY) || null);
  const [loading, setLoading]           = useState(true);

  const loadWriters = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/writers`);
      setWriters(data.writers || []);
    } catch (e) {
      console.error('[WriterContext] load failed', e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadWriters(); }, [loadWriters]);

  function selectWriter(id) {
    setActiveWriterId(id);
    if (id) localStorage.setItem(LS_KEY, id);
    else localStorage.removeItem(LS_KEY);
  }

  const activeWriter = writers.find(w => w.id === activeWriterId) || null;

  return (
    <WriterContext.Provider value={{ writers, activeWriter, activeWriterId, selectWriter, loading, reloadWriters: loadWriters }}>
      {children}
    </WriterContext.Provider>
  );
}

export function useWriter() {
  const ctx = useContext(WriterContext);
  if (!ctx) throw new Error('useWriter must be used inside WriterProvider');
  return ctx;
}
