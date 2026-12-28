// 도움말이 붙는 곳. 화면의 풍선 글(번역표 열쇠)이나 버튼 이름으로 찾는다
// '글' = 풍선 글, '^글' = 이 말로 시작하는 풍선 글, '선택자>글' = 그 요소에 적힌 이름, '@선택자' = 요소 자체
export default {
  // 상단
  new: ['새 프로젝트 탭|Ctrl+Alt+N', '새 프로젝트 탭'], open: ['프로젝트 열기|Ctrl+O'], save: ['저장|Ctrl+S'], saveas: ['저장 위치를 정해 다른 이름으로 저장|Ctrl+Shift+S'], reset: ['씬 초기화: 오브젝트, 카메라, 대사를 모두 지우고 빈 씬으로 시작'], undo: ['실행 취소|Ctrl+Z'], redo: ['다시 실행|Ctrl+Y'],
  tselect: ['선택'], tmove: ['이동'], tscale: ['크기'], trotate: ['회전'], whole: ['@#whole'], prim: ['@#prim'], set: ['인물과 배경 자동 배치'], import: ['3D 모델 불러오기 (FBX · GLB · OBJ). 파일을 화면에 끌어다 놓아도 됩니다'],
  single: ['한 화면'], dual: ['두 화면'], quad: ['네 화면'], theme: ['나이트 모드로 바꾸기', '데이 모드로 바꾸기'], lang: ['언어'], ask: ['@#helpb'], keys: ['단축키'], render: ['출력 메뉴 보기 (카메라 뷰 아래)'], update: ['새 버전 {}'],
  tabclose: ['탭 닫기'], tab: ['@.ptab'],
  // AI 연출
  chime: ['완료 알림음 끄기', '완료 알림음 켜기'], who: ['연출을 맡을 AI'], model: ['모델'], selonly: ['켜면 선택한 컷·카메라·오브젝트만 바꾸고 나머지는 그대로 둡니다. 끄면 씬 전체를 대상으로 요청대로 바꿉니다'], askbox: ['@#ask'], go: ['@.go'], mic: ['@.mic'],
  hcount: ['요청 {}개까지 보관하고, 넘으면 오래된 것부터 지웁니다. 지금 {}KB'], hclear: ['히스토리 모두 지우기 (씬은 그대로)'], hback: ['이 연출을 적용한 시점으로 돌아가기'], hundo: ['이 요청을 하기 전으로 돌아가기'], hreuse: ['요청 글을 입력칸에 다시 넣기'], hdel: ['이 기록만 지우기'],
  orig: ['원본 프롬프트 보기·바꾸기'], pout: ['프리비즈 영상을 첨부할 때와 글로만 쓸 때 중에서 골라 프롬프트 출력'],
  pvideo: ['영상 생성 사이트에 프리비즈 영상을 함께 올릴 때 씁니다. 영상 참고 안내와 컬러 대응이 들어갑니다'], ptext: ['프리비즈 영상을 올리지 않을 때 씁니다. 카메라와 인물 위치, 움직임을 모두 글로 풀어 씁니다'], vtag: ['영상 생성 사이트에서 프리비즈 영상을 부르는 이름입니다. 예: @video1, @Video1, [Video 1]'], brief: ['프리비즈 영상에 이미 보이는 렌즈, 높이, 거리, 속도는 빼고 샷 크기와 주된 움직임만 짧게 적습니다. 인물의 동작과 연기는 줄이지 않습니다'],
  rewrite: ['#dlg button>고쳐 쓰기'], pcopy: ['#dlg button>프롬프트 복사'], pstage: ['#dlg button>카메라와 배치만 복사'], ptxt: ['#dlg button>txt로 저장'],
  // 뷰
  orbit: ['화면 회전'], pan: ['화면 이동 (패닝)'], dolly: ['줌'], fitview: ['전체 보기|H'], viewsel: ['@.hud select'], lock: ['잠겨 있어 카메라를 움직일 수 없습니다. 누르면 잠금 해제', '잠금이 풀려 있습니다. 누르면 다시 잠급니다'], applyview: ['지금 보이는 시점을 이 카메라의 위치와 회전으로 넣습니다'], dropview: ['움직인 시점을 버리고 카메라 시점으로 돌아갑니다'],
  // 카메라 뷰 도구줄
  filter: ['화질 손상 필터 끄기', '화질 손상 필터 켜기 (미리보기와 출력에 함께 적용)'], preset: ['필터 프리셋'], shake: ['카메라 뷰에 스프링·핸드헬드 움직임 표시'], strength: ['필터 강도 접기', '필터 강도 펼치기'],
  fblur: ['초점이 풀린 듯 뭉개기'], fjpeg: ['JPEG 압축 노이즈'], fdown: ['해상도 저하'], fgrain: ['필름 입자'], fchroma: ['가장자리 색 번짐'], fposter: ['색 단계 뭉개기'], ffade: ['대비 낮추기'], fdesat: ['채도 낮추기'], fmosaic: ['네모 칸으로 뭉개기'], fgap: ['모자이크 1장 뒤에 블러를 몇 장 둘지 정합니다. 0이면 모든 프레임에 모자이크와 블러를 함께 겁니다'],
  ratio: ['화면 비율 {}'], quality: ['화질 (짧은 변 기준). 지금 {}×{}'], range: ['출력 범위'], crf: ['영상 압축 품질'], stills: ['컷마다 시작·끝 프레임 PNG도 저장'], voice: ['대사 음성을 넣어 출력합니다. 누르면 소리 없이 출력', '소리 없이 출력합니다. 누르면 대사 음성을 넣어 출력'], out: ['mp4로 출력'], outstop: ['출력 중단'], path: ['@.dest .path'], fname: ['파일 이름. 같은 이름이 있으면 덮어쓰지 않고 _2를 붙입니다', '파일 이름 앞부분. 뒤에 컷 번호와 컷 이름이 붙습니다'], folder: ['저장 폴더 열기'],
  // 오브젝트 목록
  foldt: ['button:not(dialog *)>펼치기', 'button:not(dialog *)>접기'], foldeye: ['폴더 전체 숨기기', '폴더 전체 보이기'], eye: ['숨기기', '보이기'], keyed: ['애니메이션 있음'], fold: ['@.fold'], obj: ['@.obj'],
  // 속성: 공통
  tabobj: ['#stabs button>오브젝트'], tabcam: ['#stabs button>카메라'], tabscene: ['#stabs button>씬'], keydot: ['{} 키 추가·삭제|Ctrl+Shift+클릭: 트랙 삭제'],
  scoord: ['.sech, h4>좌표'], pos: ['위치 X', '위치 Y', '위치 Z'], roth: ['회전 H'], rotp: ['회전 P'], rotb: ['회전 B'], scl: ['크기 X', '크기 Y', '크기 Z'],
  // 속성: 오브젝트
  objfit: ['이 오브젝트에 맞춰 보기|S'], objdel: ['삭제|Delete'], sperson: ['.sech, h4>인물'], pose: ['.row>자세'], tall: ['키'], headh: ['고개 좌우'], headp: ['고개 상하'], orient: ['.chk>이동 방향을 자동으로 바라보기'],
  smodel: ['.sech, h4>3D 모델'], mheight: ['높이'], sclip: ['.sech, h4>모델 동작'], mclip: ['.row>동작'], mstart: ['시작 (씬 시간)'], speed: ['재생 속도'], mloop: ['.chk>반복'], mstill: ['.chk>제자리에서 재생'],
  svoice: ['.sech, h4>목소리'], vname: ['.row>음성'], vpitch: ['목소리 높이'], vrate: ['말하는 속도'], hear: ['button>들어보기'], vline: ['#attr button>대사 추가'],
  scolor: ['.sech, h4>컬러'], cpick: ['컬러 직접 지정'], cnext: ['이 오브젝트만 다른 색으로 자동 배정합니다'], clock: ['전체 재배정에서 제외합니다. 다시 누르면 풀립니다'], same: ['자세나 모델을 바꾸려고 교체한 오브젝트라면 원래 오브젝트를 고르세요. 색이 같아지고 프롬프트에도 하나로 나옵니다', '같은 대상'],
  // 속성: 카메라
  pin: ['이 카메라에 고정됨. 누르면 재생 위치의 카메라를 따라갑니다', '재생 위치의 카메라를 따라가는 중. 누르면 이 카메라에 고정'], tocurve: ['커브로 보기'], viewtocam: ['마지막으로 움직인 뷰(퍼스펙티브, 컷별 카메라, 잠금을 푼 출력 뷰)의 시점을 이 카메라에 넣습니다'], camtoview: ['마지막으로 움직인 뷰를 이 카메라가 보는 위치로 옮깁니다'],
  slens: ['.sech, h4>렌즈'], focal: ['초점거리 mm', '{}mm 렌즈'], srig: ['.sech, h4>카메라 성격'], rtripod: ['.tgrid button>고정 삼각대'], rsteady: ['.tgrid button>스테디캠'], rshoulder: ['.tgrid button>숄더 핸드헬드'], rheavy: ['.tgrid button>무거운 카메라 (지나쳤다 복귀)'], rchase: ['.tgrid button>추격 카메라'],
  scut: ['.sech, h4>컷'], cutlen: ['길이'], cutin: ['씬 시작'],
  smove: ['.sech, h4>카메라 무브 수정'], mpush: ['.tgrid button>푸시인'], mpull: ['.tgrid button>풀아웃'], mleft: ['.tgrid button>트럭 왼쪽'], mright: ['.tgrid button>트럭 오른쪽'], mcrane: ['.tgrid button>크레인 업'], morbit: ['.tgrid button>오빗 90°'], mzoom: ['.tgrid button>줌인'], mdz: ['.tgrid button>돌리 줌'],
  strack: ['.sech, h4>추적'], target: ['.row>바라볼 대상'], aimh: ['조준 높이'], framex: ['화면 배치 X'], framey: ['화면 배치 Y'], follow: ['.chk>대상과 함께 이동'],
  saim: ['.sech, h4>시선 관성'], smov: ['.sech, h4>이동 관성'], spring: ['.chk>딜레이·스프링 사용'], delay: ['시선 딜레이 초', '이동 딜레이 초'], freq: ['시선 스프링 세기', '이동 스프링 세기'], damp: ['시선 감쇠', '이동 감쇠'], dead: ['무반응 구역 °'], maxv: ['최대 회전속도 °/s'],
  shh: ['.sech, h4>핸드헬드'], hhamount: ['떨림 정도 %'], hhspeed: ['속도 배율'], hhtremor: ['손떨림(잔진동) %'], hhbreath: ['호흡 %'], hhstep: ['걸음 충격 %'], hhroll: ['기울어짐 %'], hhseed: ['세기는 그대로 두고 흔들리는 모양만 바꿉니다'],
  // 속성: 씬
  cmode: ['.row>배정 방식'], mono: ['양 끝을 끌면 범위, 가운데를 끌면 위치가 바뀝니다. 배경은 이 안의 회색으로만 칠합니다'], recolor: ['모든 오브젝트의 컬러를 새로 배정합니다. 누를 때마다 다른 조합이 나옵니다'], sscreen: ['.sech, h4>화면'], sky: ['.row>하늘'], floor: ['.row>바닥'], grid: ['.chk>바닥 격자 (카메라 이동이 잘 읽힘)'], shadow: ['.chk>그림자'],
  // 타임라인
  bcuts: ['#btabs button>컷 편집'], bcurve: ['#btabs button>커브'], bdope: ['#btabs button>도프시트'], trim: ['.trims button>길이만'], roll: ['.trims button>경계 이동'], stretch: ['.trims button>속도까지'], objkeys: ['@#objkeys'],
  addcut: ['지금 뷰 시점으로 카메라와 컷 추가'], cut: ['재생 위치에서 컷 자르기|K'], dup: ['선택한 컷 복제'], delcut: ['선택한 컷 삭제|Delete'], fitcuts: ['모든 컷 보기|H'], line: ['재생 위치에 대사 추가'], linesound: ['대사 소리 끄기', '대사 소리 켜기'],
  ireal: ['^현실적'], ilinear: ['^리니어'], iease: ['^이즈'], iin: ['^천천히 출발'], iout: ['^천천히 도착'], istep: ['^계단##step'], iflat: ['^수평'], ibreak: ['^핸들 분리'], fitkeys: ['모든 키 보기|H'], keytime: ['키 시간'], keyval: ['키 값'], trk: ['@.trk'],
  start: ['처음으로|Shift+F'], pkey: ['이전 키|Ctrl+F'], prev: ['이전 프레임|F'], play: ['@#play'], next: ['다음 프레임|G'], nkey: ['다음 키|Ctrl+G'], loop: ['반복 재생'], time: ['현재 시간'], rec: ['선택한 대상의 지금 상태를 키로 기록|F9'], autokey: ['@#auto'], fps: ['초당 프레임 수'], meas: ['재생 중 실제로 표시된 속도'],
  // 창
  lwho: ['.row>말하는 사람'], lmood: ['.row>말투'], lrate: ['.linef .row>속도'], lat: ['.row>시작 (컷 안)'], sbg: ['#dlg .row>배경'], scount: ['#dlg .row>인물 수'], sclear: ['.chk>기존 오브젝트를 지우고 새로 배치'], split: ['드래그해서 창 크기 조절 · 더블클릭하면 기본 크기'],
};
