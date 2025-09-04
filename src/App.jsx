// Jukebox QR – YouTube (gratis) – React single-file app
// ------------------------------------------------------

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import { v4 as uuidv4 } from "uuid";
import { Play, SkipForward, ListPlus, QrCode } from "lucide-react";
import YouTube from "react-youtube";

// Firebase SDK (modular)
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import {
  getFirestore,
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  orderBy,
  query,
  deleteDoc,
  doc,
  updateDoc,
  setDoc,
} from "firebase/firestore";

// Tu configuración de Firebase
const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_PROJECT_ID.firebaseapp.com",
  projectId: "TU_PROJECT_ID",
  storageBucket: "TU_PROJECT_ID.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:xxxxxxxxxxxxxxxxxxxxxx",
};

// Inicializa Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const db = getFirestore(app);

// ----------------- Componente Principal -----------------
export default function App() {
  const [queue, setQueue] = useState([]);
  const [nowPlaying, setNowPlaying] = useState(null);
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const qrCanvasRef = useRef(null);

  // Sala
  const [room, setRoom] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let r = params.get("room");
    if (!r) {
      r = "main";
      params.set("room", r);
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, "", newUrl);
    }
    setRoom(r);
  }, []);

  // Suscripción a cola y sala
  useEffect(() => {
    if (!room) return;

    const q = query(
      collection(db, `rooms/${room}/queue`),
      orderBy("addedAt", "asc")
    );

    const unsubQueue = onSnapshot(q, (snap) => {
      const items = [];
      snap.forEach((doc) => items.push({ id: doc.id, ...doc.data() }));
      setQueue(items);
    });

    const stateRef = doc(db, `rooms/${room}`);
    const unsubState = onSnapshot(stateRef, (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setNowPlaying(d.nowPlaying || null);
      } else {
        setDoc(stateRef, { createdAt: serverTimestamp() }, { merge: true });
      }
    });

    return () => {
      unsubQueue();
      unsubState();
    };
  }, [room]);

  // Genera QR
  useEffect(() => {
    if (!qrOpen || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, window.location.href, { width: 256 });
  }, [qrOpen]);

  // Helpers
  const extractYouTubeId = (input) => {
    try {
      const url = new URL(input);
      if (url.hostname.includes("youtu.be")) return url.pathname.slice(1);
      if (url.searchParams.get("v")) return url.searchParams.get("v");
      if (url.pathname.startsWith("/shorts/")) return url.pathname.split("/")[2];
    } catch (_) {
      if (/^[a-zA-Z0-9_-]{6,}$/.test(input)) return input;
    }
    return null;
  };

  const fetchYouTubeOEmbed = async (videoId) => {
    const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("No se pudo obtener info del video");
    const data = await res.json();
    return { title: data.title, thumbnail: data.thumbnail_url };
  };

  // Añadir canción
  const addToQueue = async () => {
    setError(null);
    const videoId = extractYouTubeId(input.trim());
    if (!videoId) {
      setError("Pega un enlace o ID válido de YouTube");
      return;
    }
    setAdding(true);
    try {
      const meta = await fetchYouTubeOEmbed(videoId);
      const roomCol = collection(db, `rooms/${room}/queue`);
      await addDoc(roomCol, {
        videoId,
        title: meta.title,
        thumbnail: meta.thumbnail,
        addedAt: serverTimestamp(),
        addedBy: uuidv4().slice(0, 8),
      });
      setInput("");
    } catch (e) {
      setError(e.message || "Error al añadir");
    } finally {
      setAdding(false);
    }
  };

  // Control de reproducción
  const startIfIdle = async () => {
    if (nowPlaying || queue.length === 0) return;
    await updateNextTrack();
  };

  const updateNextTrack = async () => {
    if (queue.length === 0) {
      await updateDoc(doc(db, `rooms/${room}`), { nowPlaying: null });
      return;
    }
    const next = queue[0];
    await updateDoc(doc(db, `rooms/${room}`), {
      nowPlaying: {
        videoId: next.videoId,
        title: next.title,
        thumbnail: next.thumbnail,
        startedAt: Date.now(),
      },
    });
    await deleteDoc(doc(db, `rooms/${room}/queue/${next.id}`));
  };

  const onEnded = async () => {
    await updateNextTrack();
  };

  const opts = useMemo(() => ({
    height: "360",
    width: "640",
    playerVars: { autoplay: 1, controls: 1 },
  }), []);

  // ----------------- UI -----------------
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 to-slate-800 text-white p-4">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 mb-6">
          <h1 className="text-2xl md:text-3xl font-bold">
            🎉 Jukebox QR – Sala: <span className="text-emerald-300">{room}</span>
          </h1>
          <div className="flex items-center gap-2">
            <button onClick={() => setQrOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-700 hover:bg-slate-600 shadow">
              <QrCode className="w-5 h-5" /> QR
            </button>
            <button onClick={startIfIdle} className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 shadow">
              <Play className="w-5 h-5" /> Iniciar
            </button>
            <button onClick={updateNextTrack} className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-600 hover:bg-blue-500 shadow">
              <SkipForward className="w-5 h-5" /> Siguiente
            </button>
          </div>
        </header>

        {/* Player y Form */}
        <div className="grid md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-slate-900/60 border border-slate-700 rounded-2xl p-4 shadow-lg">
            <h2 className="text-lg font-semibold mb-3">Ahora suena</h2>
            {nowPlaying ? (
              <div>
                <div className="aspect-video w-full max-w-3xl">
                  <YouTube videoId={nowPlaying.videoId} opts={opts} onEnd={onEnded} />
                </div>
                <p className="mt-2 text-slate-200 line-clamp-2">{nowPlaying.title}</p>
              </div>
            ) : (
              <p className="text-slate-400">Nada en reproducción. Pulsa <span className="font-semibold">Iniciar</span> para comenzar.</p>
            )}
          </div>

          <div className="bg-slate-900/60 border border-slate-700 rounded-2xl p-4 shadow-lg">
            <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
              <ListPlus className="w-5 h-5"/> Añadir canción
            </h2>
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button onClick={addToQueue} disabled={adding} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50">Añadir</button>
            </div>
            {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
          </div>
        </div>

        {/* Cola */}
        <section className="mt-6">
          <h2 className="text-lg font-semibold mb-3">En cola ({queue.length})</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {queue.map((item) => (
              <motion.div key={item.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-slate-900/60 border border-slate-700 rounded-2xl p-3 flex gap-3 items-center">
                <img src={item.thumbnail} alt="thumb" className="w-20 h-14 object-cover rounded-xl" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{item.title}</p>
                  <p className="text-xs text-slate-400">Añadido por {item.addedBy || "alguien"}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* QR Modal */}
        {qrOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={() => setQrOpen(false)}>
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-xl font-semibold mb-4">Comparte este QR</h3>
              <canvas ref={qrCanvasRef} className="mx-auto"/>
              <p className="text-center text-slate-400 text-sm mt-3 break-all">{window.location.href}</p>
              <button onClick={() => setQrOpen(false)} className="w-full mt-4 px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600">Cerrar</button>
            </div>
          </div>
        )}

        <footer className="mt-10 text-center text-slate-500 text-xs">
          <p>Tip: puedes crear varias salas con <code>?room=mi_fiesta</code>. Pega esa URL en el QR.</p>
        </footer>
      </div>
    </div>
  );
}
