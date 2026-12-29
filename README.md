# Moo-Previz

영상 AI(Seedance, Kling 등)에 넣을 참조 영상을 만드는 3D 프리비즈 앱입니다. 프롬프트를 붙여 넣으면 AI가 컷마다 인물, 배경, 동선, 카메라를 연출하고, 컷 길이와 앵글은 직접 고칠 수 있습니다.

## 설치

Claude Code, Codex, Antigravity처럼 **내 PC에서 명령을 실행할 수 있는 AI**에 아래 한 줄을 붙여 넣으세요.

```text
https://github.com/vegitaprince/previz-studio 의 INSTALL.md를 읽고 그대로 설치한 뒤 실행까지 해줘
```

AI 없이 설치하려면 PowerShell을 열고 아래 명령을 실행하세요.

```powershell
irm https://raw.githubusercontent.com/vegitaprince/previz-studio/main/install.ps1 | iex
```

윈도우 10(1809) 이상 64비트에서 됩니다. 화면은 크롬이나 엣지로 띄웁니다.

### 맥 (베타)

macOS 13.5 이상에서 됩니다. AI에 위의 한 줄을 똑같이 붙여 넣거나, 터미널에서 아래 명령을 실행하세요.

```bash
curl -fsSL https://raw.githubusercontent.com/vegitaprince/previz-studio/main/install-mac.sh | bash
```

자동 시험만 거친 시험판입니다. 대사 음성을 영상에 넣어 출력하는 기능은 아직 없습니다. 문제가 있으면 [Issues](https://github.com/vegitaprince/previz-studio/issues)에 알려 주세요.

## 할 수 있는 일

- 프롬프트로 여러 컷의 3D 프리비즈 만들기, 원하는 컷만 말로 다시 연출하기
- 타임라인에서 컷 길이와 속도, 카메라 앵글과 커브 직접 고치기
- 고친 내용을 반영해 영상 AI용 프롬프트 다시 쓰기
- 모형을 그대로 베끼지 않게 하는 필터를 걸어 MP4로 출력하기
- FBX, GLB, OBJ 모델 불러오기, 대사와 음성 넣기
- 한국어, 영어, 일본어 화면

## 알아둘 점

- **AI 연출**은 내 Claude, ChatGPT, Google 계정으로 Claude Code, Codex, Antigravity를 거쳐 씁니다. 설치와 로그인은 앱의 버튼으로 할 수 있습니다. 연출을 시키거나 프롬프트를 고쳐 쓸 때 입력한 글과 씬 정보가 고른 AI로 전송됩니다.
- **프로젝트**는 내 컴퓨터의 `Moo-Previz` 폴더 안 `data`에만 저장됩니다.
- **자동 업데이트**: 앱을 켜면 이 저장소에 새 버전이 있는지 확인해 받아 두고, 다음에 켤 때 적용합니다. 새 버전이 켜지지 않으면 이전 버전으로 돌아갑니다.
- **음성 입력**을 켜면 말한 내용이 브라우저의 온라인 음성 인식 서비스로 전송됩니다.

## 사용 조건

무료로 쓸 수 있고, 만든 영상은 상업적으로 써도 됩니다. 앱을 다시 배포하거나 판매하는 것은 안 됩니다. 자세한 내용은 [LICENSE](LICENSE)에 있습니다.
