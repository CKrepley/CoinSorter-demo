export interface LastChoice {
  groupId: string; // "" = no group
  categoryId: string;
}

export async function getLastChoice(): Promise<LastChoice | null> {
  const { lastChoice } = await chrome.storage.local.get("lastChoice");
  return (lastChoice as LastChoice | undefined) ?? null;
}

export async function setLastChoice(choice: LastChoice): Promise<void> {
  await chrome.storage.local.set({ lastChoice: choice });
}
