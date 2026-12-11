import { useEffect, useState } from 'react';
import { paymentsApi } from '../api/endpoints.js';
import { NATIONAL_BANKS } from '../utils/banks.js';

const BANKS_KEY = 'iw.banks';

function readStored() {
  try {
    const list = JSON.parse(localStorage.getItem(BANKS_KEY));
    return Array.isArray(list) && list.length ? list : null;
  } catch {
    return null;
  }
}

// Lista de bancos para el Pago Móvil: la guardada o la copia local al instante,
// y se refresca con el servidor si hay conexión.
export function useBanks() {
  const [banks, setBanks] = useState(() => readStored() ?? NATIONAL_BANKS);

  useEffect(() => {
    let alive = true;
    paymentsApi
      .banks()
      .then(({ banks: list }) => {
        if (!alive || !list?.length) return;
        localStorage.setItem(BANKS_KEY, JSON.stringify(list));
        setBanks(list);
      })
      .catch(() => {
        /* sin conexión: se queda la lista local */
      });
    return () => {
      alive = false;
    };
  }, []);

  return banks;
}
