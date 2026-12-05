# Customising the theme

The bot uses the same default orange-and-gold palette as the current welcome card. Set a host-wide default in `testify.config.json`:

```json
{
	"theme": {
		"brand": "#ff9f1c",
		"highlight": "#ffc93c",
		"backgroundFrom": "#1e1f22",
		"backgroundTo": "#2b2d31",
		"surface": "#313338",
		"track": "#383a40",
		"text": "#ffffff",
		"muted": "#c9ccd1",
		"scrimOpacity": 0.55,
		"embedColours": "theme"
	}
}
```

Only `#RRGGBB` hex values are accepted for core colours. Missing or `null` fields inherit the built-in default or the host value below it. Server managers can override those colours from the dashboard; **Reset to default** deletes the server overrides.

Set `embedColours` to `category` to keep the older one-colour-per-category embed look. The default is `theme`. Fixed outcome, moderation, audit and operator colours remain unchanged.

The scrim opacity controls the fixed dark overlay on uploaded welcome-card backgrounds and is host-only. It accepts 0 through 0.8 and defaults to 0.55.

The bot's welcome card, rank card and both leaderboards use these colours. Gold, silver and bronze medals remain fixed.
