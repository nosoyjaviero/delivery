'use client';

import SUPER_ADMIN_GUARD from '@/lib/hoc/SUPER_ADMIN_GUARD';
import AppearanceEditor from '@/lib/ui/screens/super-admin/visual-editor/appearance';

export default SUPER_ADMIN_GUARD(AppearanceEditor);
