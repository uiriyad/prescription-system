import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/hind-siliguri/400.css";
import "@fontsource/hind-siliguri/600.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Verify } from "./Verify";

// /v/<prescription id>: the public check behind the QR on a printed prescription.
const verify = location.pathname.match(/^\/v\/([0-9a-f-]{36})$/i);
createRoot(document.getElementById("root")!).render(verify ? <Verify id={verify[1]!} /> : <App />);
if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js");
