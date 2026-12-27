# 설치 안내

AI 도구(Claude Code, Codex, Antigravity 등)와 사람이 함께 보는 문서입니다.

## 설치 명령

윈도우 10(1809) 이상 64비트에서 PowerShell로 실행합니다. 관리자 권한은 필요 없습니다.

```powershell
irm https://raw.githubusercontent.com/vegitaprince/previz-studio/main/install.ps1 | iex
```

명령 하나가 아래 일을 모두 합니다. 실행 전에 [install.ps1](install.ps1)의 내용을 확인할 수 있습니다.

1. 이 저장소의 최신 릴리스에서 앱을 받고 해시를 확인합니다.
2. nodejs.org에서 Node.js를 받고 해시와 서명을 확인합니다. 이 앱 전용이라 PC에 설치된 다른 Node.js에는 영향이 없습니다.
3. `%USERPROFILE%\Moo-Previz` 폴더에 풉니다. 이름을 바꾸기 전(1.0.1까지)에 설치한 PC에서는 쓰던 `PrevizStudio` 폴더를 그대로 씁니다.
4. ffmpeg가 없으면 winget으로 설치합니다. 영상 출력에 필요합니다.
5. 바탕화면에 바로가기를 만들고 앱을 켭니다. 앱이 처음 켜질 때 시작 메뉴에도 등록됩니다.

인터넷 속도에 따라 몇 분 걸릴 수 있으니, AI 도구로 실행할 때는 제한 시간을 10분으로 잡으세요.

## 확인할 것

끝에 나오는 요약에서 다음을 확인합니다.

- `Running : yes`: 앱이 켜졌습니다.
- `ffmpeg : found`: 영상 출력을 쓸 수 있습니다. `missing`이면 `winget install Gyan.FFmpeg`를 실행합니다.

## 사용자가 직접 할 일

AI 연출을 쓰려면 앱 왼쪽 위에서 Claude, GPT, Gemini 중 하나를 고릅니다. 연결되어 있지 않으면 **설치하고 로그인** 버튼이 나옵니다. 누르면 필요한 공식 프로그램(Claude Code, Codex CLI, Antigravity CLI)을 winget으로 설치하고 브라우저에 로그인 페이지를 엽니다. 로그인은 사용자가 직접 합니다. 앱의 다른 기능은 로그인 없이 쓸 수 있습니다.

## 업데이트와 복구

앱이 새 버전을 스스로 받아 두고 다음에 켤 때 적용합니다. 문제가 생기면 설치 명령을 다시 실행하세요. 프로젝트는 그대로 남습니다.

## 삭제

앱을 닫고 바탕화면과 시작 메뉴의 바로가기, `%USERPROFILE%\Moo-Previz`(이전 설치는 `PrevizStudio`) 폴더를 지웁니다. 만든 프로젝트는 그 안의 `data` 폴더에 있으니 필요하면 먼저 옮겨 두세요.
