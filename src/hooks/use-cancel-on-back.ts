import { useCallback, useContext, useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { NavigationContext, useFocusEffect } from '@react-navigation/native';

import { subscribeCancelOnBack, type BackSources } from '@/lib/cancel-on-back';

function platformBackSources(): BackSources {
  if (Platform.OS === 'android') {
    return {
      hardwareBack: (handler) => {
        const sub = BackHandler.addEventListener('hardwareBackPress', handler);
        return () => sub.remove();
      },
    };
  }
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return {
      keyDown: (handler) => {
        const listener = (e: KeyboardEvent) => handler(e.key);
        document.addEventListener('keydown', listener);
        return () => document.removeEventListener('keydown', listener);
      },
    };
  }
  return {};
}

/**
 * Modul de selecție (sau altă stare temporară) al unui ecran: cât timp `active` e true,
 *   - Android: butonul Back anulează starea și NU navighează (al doilea Back navighează normal);
 *   - web: Escape anulează starea;
 *   - toate platformele: ieșirea din ecran (alt tab, Back-ul browserului, notificare, swipe pe iOS)
 *     anulează starea, ca la întoarcere ecranul să nu mai fie în selecție.
 *
 * Abonarea la Back se face abia când `active` devine true: BackHandler cheamă abonații de la
 * ultimul spre primul, deci aceasta are prioritate față de `useExitConfirm` și de navigare.
 */
export function useCancelOnBack(active: boolean, onCancel: () => void) {
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      return subscribeCancelOnBack(platformBackSources(), () => onCancelRef.current());
    }, [active]),
  );

  useCloseOnBlur(active, () => onCancelRef.current());
}

/**
 * O foaie / un meniu / o selecție a ecranului se închide când ecranul pierde focusul (alt tab,
 * Back-ul browserului, tap pe o notificare care deschide alt ecran). Pe web, `Modal` din
 * react-native-web e un portal în `document.body` și rămânea deasupra noului ecran: ecranul
 * vechi doar se ascunde (`display: none`), nu se demontează.
 *
 * În afara unui ecran (componentă montată la rădăcină, fără navigator) nu face nimic.
 */
export function useCloseOnBlur(visible: boolean, onClose: () => void) {
  // useContext, nu useNavigation(): acela aruncă în afara unui navigator.
  const navigation = useContext(NavigationContext);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!visible || !navigation) return;
    return navigation.addListener('blur', () => onCloseRef.current());
  }, [visible, navigation]);
}
