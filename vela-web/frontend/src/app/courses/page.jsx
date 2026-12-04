'use client';

import Shell from '../../views/LayoutShellView';
import { Catalog } from '../../views/LearningView';
export default function Page() {
  return <Shell publicPage>{user => <Catalog user={user} />}</Shell>;
}
