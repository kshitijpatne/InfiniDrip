// Browser entry: open or migrate the local project before mounting editing controls.
import { defaultArtworkAssetStore, mountApp } from "./ui";
import { openProjectWorkflow } from "./ui/project-workflow";
import { createThemeController } from "./ui/theme-controller";
import { startWithRecovery } from "./ui/startup-recovery";

const rootCandidate = document.querySelector<HTMLDivElement>("#app");
if (!rootCandidate) throw new Error("InfiniDrip application host is missing.");
const root: HTMLDivElement = rootCandidate;
// One controller for the page: it also follows the OS while startup recovery is showing.
const themeController = createThemeController();

void startWithRecovery(root, {
  open: async () => {
    const artworkAssetStore = defaultArtworkAssetStore();
    const projectWorkflow = await openProjectWorkflow({
      repositoryOptions: { onVersionChange: () => { root.dataset.projectStorageChanged = "true"; } },
      artworkStore: artworkAssetStore,
    });
    return { projectWorkflow, artworkAssetStore };
  },
  mount: (opened) => mountApp(root, { ...opened, themeController }),
  release: ({ projectWorkflow }) => projectWorkflow.close(),
});
