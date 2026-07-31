import type { FirebackApi } from "../../preload/index";

declare global {
  interface Window {
    fireback: FirebackApi;
  }
}
