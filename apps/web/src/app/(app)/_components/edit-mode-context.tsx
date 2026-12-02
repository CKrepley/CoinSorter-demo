"use client";

import { createContext, useContext, useEffect, useState } from "react";

const STORAGE_KEY = "coinsorter:edit-mode";

const EditModeContext = createContext<{
  editMode: boolean;
  setEditMode: (next: boolean) => void;
} | null>(null);

export function EditModeProvider({ children }: { children: React.ReactNode }) {
  const [editMode, setEditMode] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditMode(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  const handleSetEditMode = (next: boolean) => {
    setEditMode(next);
    window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  };

  return (
    <EditModeContext.Provider value={{ editMode, setEditMode: handleSetEditMode }}>
      {children}
    </EditModeContext.Provider>
  );
}

export function useEditMode() {
  const ctx = useContext(EditModeContext);
  if (!ctx) throw new Error("useEditMode must be used within an EditModeProvider");
  return ctx;
}
