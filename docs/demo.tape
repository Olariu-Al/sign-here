# Records docs/demo.mp4 + docs/demo.gif from one live 1Claw run (uses 1 signature): vhs docs/demo.tape
Output docs/demo.mp4
Output docs/demo.gif
Set Shell bash
Set FontSize 18
Set Width 1280
Set Height 720
Set Padding 20
Set TypingSpeed 25ms
Set Theme "Catppuccin Mocha"

Hide
Type `export PS1='> ' && clear` Enter
Show

Type "# sign-here: an AI agent signs EIP-712 orders, the key stays in 1Claw's HSM" Enter
Sleep 1s
Type "# the agent holds only an ocv_ agent key; there is no private key anywhere on this machine" Enter
Sleep 1s
Type "# 1Claw signs, then a local viem verifier checks it offline" Enter
Type "npm run -s demo" Enter
Wait@20s
Sleep 8s
Type "# real order: VALID. one field edited: INVALID. unlisted contract: blocked by 1Claw (403)" Enter
Sleep 5s
