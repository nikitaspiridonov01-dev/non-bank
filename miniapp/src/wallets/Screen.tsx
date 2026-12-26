import { useNav } from "../nav.tsx";
import { MoveScreen } from "./Move.tsx";
import { MoveRow, useWatch } from "./parts.tsx";
import { WalletScreen } from "./Wallet.tsx";
import { WalletsScreen } from "./Wallets.tsx";

/** The screens about wallets under one way in: a transfer, one wallet, or all of them. */
export function Screen({ wallet, move }: { wallet?: string | undefined; move?: string | undefined }) {
  return move ? <MoveScreen id={move} /> : wallet ? <WalletScreen id={wallet} /> : <WalletsScreen />;
}

/** A transfer among everything else that happened: a row of the list on the first page. */
export function Row({ id }: { id: string }) {
  const nav = useNav();
  const { picture } = useWatch();
  const shown = picture.byId.get(id);
  return shown ? <MoveRow shown={shown} onClick={() => nav.open({ name: "wallets", move: id })} /> : null;
}
