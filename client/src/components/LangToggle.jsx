import React from 'react';
import { ToggleButtonGroup, ToggleButton } from '@mui/material';
import { LANG, setLang, t } from '../i18n';

/** Kannada / English switch. Saved in the browser; the page reloads in the chosen language. */
export default function LangToggle({ sx }) {
  return (
    <ToggleButtonGroup size="small" exclusive value={LANG} onChange={(e, v) => v && v !== LANG && setLang(v)}
      sx={{ ml: 1, '& .MuiToggleButton-root': { py: 0.25, px: 1.25, fontSize: 12, fontWeight: 700, textTransform: 'none' }, ...sx }}
      aria-label={t("Language / ಭಾಷೆ")}>
      <ToggleButton value="kn">ಕನ್ನಡ</ToggleButton>
      <ToggleButton value="en">{t("English")}</ToggleButton>
    </ToggleButtonGroup>
  );
}
