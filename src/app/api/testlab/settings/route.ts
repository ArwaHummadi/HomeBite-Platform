// Test Lab settings. GET every platform setting, read only.
import { settingRows } from "@/server/testlab/settings-view";
import { labRoute } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

export const GET = labRoute(async () => ({ settings: await settingRows() }));
