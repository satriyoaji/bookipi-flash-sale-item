import { create } from 'zustand';

interface AppStore {
  userId: string;
  setUserId: (id: string) => void;
  purchaseId: string | null;
  setPurchaseId: (id: string | null) => void;
  purchaseAttempted: boolean;
  setPurchaseAttempted: (v: boolean) => void;
  reset: () => void;
}

export const useAppStore = create<AppStore>((set) => ({
  userId: '',
  setUserId: (id) => set({ userId: id }),
  purchaseId: null,
  setPurchaseId: (id) => set({ purchaseId: id }),
  purchaseAttempted: false,
  setPurchaseAttempted: (v) => set({ purchaseAttempted: v }),
  reset: () => set({ purchaseId: null, purchaseAttempted: false }),
}));
