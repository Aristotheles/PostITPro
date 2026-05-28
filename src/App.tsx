import { useState, useEffect } from "react";
import Manager from "./windows/Manager";
import NoteWindow from "./windows/Note";

// Hash-based routing: #note/<id> → Note penceresi, diger → Manager
// Listen to hash change to handle dynamics properly
function App() {
  const [hash, setHash] = useState(window.location.hash);

  useEffect(() => {
    const handleHashChange = () => {
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const isNote = hash.startsWith("#note/");
  return isNote ? <NoteWindow key={hash} /> : <Manager />;
}

export default App;
