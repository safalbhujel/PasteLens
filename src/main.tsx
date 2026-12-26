import { createRoot } from "react-dom/client";
import { Toaster, toast } from "sonner";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import "./styles.css";
const update = registerSW({
  onNeedRefresh() {
    toast("A PasteLens update is available.", {
      duration: Infinity,
      action: { label: "Reload", onClick: () => void update(true) },
    });
  },
});
createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <Toaster position="bottom-center" richColors />
  </>,
);
