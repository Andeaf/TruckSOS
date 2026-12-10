/**
 * „Back” anulează întâi starea temporară a ecranului (modul de selecție), abia al doilea „Back”
 * navighează (bug-ul din 10 dec 2026, Android 1.0.8: Back în lista de conversații cu selecția
 * activă te ducea în canalul global în loc să anuleze selecția).
 *
 * Logica pură, fără React Native, ca să poată fi testată în Node (tests/unit/cancel-on-back.test.ts);
 * legarea de platformă e în hooks/use-cancel-on-back.ts.
 */

/** Sursele de „înapoi” ale platformei; fiecare întoarce funcția de dezabonare. */
export interface BackSources {
  /**
   * Android: butonul fizic (BackHandler). Handler-ul întoarce `true` = evenimentul e consumat.
   * BackHandler cheamă abonații de la ultimul spre primul, deci abonarea făcută la intrarea în
   * modul de selecție (după `useExitConfirm` sau după abonarea navigării) e chemată prima.
   */
  hardwareBack?: (handler: () => boolean) => () => void;
  /** Web: tastatura (Escape). */
  keyDown?: (handler: (key: string) => void) => () => void;
}

/**
 * Cât timp abonarea e activă: Back-ul fizic (Android) și Escape (web) cheamă `onCancel` și
 * consumă evenimentul. Pe iOS nu există nicio sursă: acolo selecția se anulează la ieșirea din
 * ecran (vezi `useCancelOnBack`).
 */
export function subscribeCancelOnBack(sources: BackSources, onCancel: () => void): () => void {
  const unsubscribers: (() => void)[] = [];
  if (sources.hardwareBack) {
    unsubscribers.push(
      sources.hardwareBack(() => {
        onCancel();
        return true;
      }),
    );
  }
  if (sources.keyDown) {
    unsubscribers.push(
      sources.keyDown((key) => {
        if (key === 'Escape') onCancel();
      }),
    );
  }
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

/**
 * Ținta tap-ului pe tab-ul Chat (driver și mecanic): lista de conversații, scoțând din stivă tot ce
 * e deasupra ei (`pop: true`).
 *
 * Fără `pop`, React Navigation 7 nu se mai întoarce la un ecran existent: NAVIGATE către `index`
 * când în vârf e un chat sau canalul ÎMPINGE o listă nouă peste el (stiva devine
 * `[index, channel/[id], index]`). Lista arăta la fel, dar Back-ul de pe Android (și swipe-ul de pe
 * iOS) scotea lista de deasupra și te ducea în chatul / canalul de dedesubt.
 */
export const CONVERSATIONS_LIST_TARGET = { screen: 'index', pop: true } as const;
