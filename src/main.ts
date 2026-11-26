// Browser entry: open or migrate the local project before mounting editing controls.
import { defaultArtworkAssetStore, mountApp } from "./ui";
import { openProjectWorkflow } from "./ui/project-workflow";
import { startWithRecovery } from "./ui/startup-recovery";

const rootCandidate = document.querySelector<HTMLDivElement>("#app");
if (!rootCandidate) throw new Error("InfiniDrip application host is missing.");
const root: HTMLDivElement = rootCandidate;

void startWithRecovery(root, {
  open: async () => {
    const artworkAssetStore = defaultArtworkAssetStore();
    const projectWorkflow = await openProjectWorkflow({
      repositoryOptions: { onVersionChange: () => { root.dataset.projectStorageChanged = "true"; } },
      artworkStore: artworkAssetStore,
    });
    return { projectWorkflow, artworkAssetStore };
  },
  mount: (opened) => mountApp(root, opened),
  release: ({ projectWorkflow }) => projectWorkflow.close(),
});
