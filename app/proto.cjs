// Zero-dependency Protobuf wire codec and Cockatrice v14 protocol definitions.
// Matches libcockatrice_protocol/pb (Cockatrice 3.1.2).

const MASK64 = 0xffffffffffffffffn

function encodeVarint(value, out) {
  let v = typeof value === 'bigint' ? value & MASK64 : BigInt.asUintN(64, BigInt(Math.trunc(value)))
  while (v > 0x7fn) {
    out.push(Number((v & 0x7fn) | 0x80n))
    v >>= 7n
  }
  out.push(Number(v))
}

function decodeVarint(buf, state) {
  let result = 0n
  let shift = 0n
  while (state.pos < state.end) {
    const b = buf[state.pos++]
    result |= BigInt(b & 0x7f) << shift
    if ((b & 0x80) === 0) return result
    shift += 7n
    if (shift > 63n) throw new Error('Varint too long')
  }
  throw new Error('Unexpected end of protobuf buffer')
}

function zigzagEncode32(n) {
  const i = n | 0
  return ((i << 1) ^ (i >> 31)) >>> 0
}

function zigzagDecode32(v) {
  const u = Number(v & 0xffffffffn) >>> 0
  return (u >>> 1) ^ -(u & 1)
}

function skipField(buf, state, wire) {
  switch (wire) {
    case 0:
      decodeVarint(buf, state)
      return
    case 1:
      if (state.pos + 8 > state.end) throw new Error('Truncated 64-bit field')
      state.pos += 8
      return
    case 2: {
      const len = Number(decodeVarint(buf, state))
      if (len < 0 || state.pos + len > state.end) throw new Error('Truncated length-delimited field')
      state.pos += len
      return
    }
    case 5:
      if (state.pos + 4 > state.end) throw new Error('Truncated 32-bit field')
      state.pos += 4
      return
    default:
      throw new Error('Unsupported wire type ' + wire)
  }
}

const Enums = {
  MessageType: {
    RESPONSE: 0,
    SESSION_EVENT: 1,
    GAME_EVENT_CONTAINER: 2,
    ROOM_EVENT: 3,
  },
  ResponseCode: {
    RespNotConnected: -1,
    RespNothing: 0,
    RespOk: 1,
    RespNotInRoom: 2,
    RespInternalError: 3,
    RespInvalidCommand: 4,
    RespInvalidData: 5,
    RespNameNotFound: 6,
    RespLoginNeeded: 7,
    RespFunctionNotAllowed: 8,
    RespGameNotStarted: 9,
    RespGameFull: 10,
    RespContextError: 11,
    RespWrongPassword: 12,
    RespSpectatorsNotAllowed: 13,
    RespOnlyBuddies: 14,
    RespUserLevelTooLow: 15,
    RespInIgnoreList: 16,
    RespWouldOverwriteOldSession: 17,
    RespChatFlood: 18,
    RespUserIsBanned: 19,
    RespAccessDenied: 20,
    RespUsernameInvalid: 21,
    RespRegistrationRequired: 22,
    RespRegistrationAccepted: 23,
    RespUserAlreadyExists: 24,
    RespEmailRequiredToRegister: 25,
    RespTooManyRequests: 26,
    RespPasswordTooShort: 27,
    RespAccountNotActivated: 28,
    RespRegistrationDisabled: 29,
    RespRegistrationFailed: 30,
    RespActivationAccepted: 31,
    RespActivationFailed: 32,
    RespRegistrationAcceptedNeedsActivation: 33,
    RespClientIdRequired: 34,
    RespClientUpdateRequired: 35,
    RespServerFull: 36,
    RespEmailBlackListed: 37,
    RespPasswordChangeRequired: 38,
  },
  CardAttribute: {
    1: 'AttrTapped',
    2: 'AttrAttacking',
    3: 'AttrFaceDown',
    4: 'AttrColor',
    5: 'AttrPT',
    6: 'AttrAnnotation',
    7: 'AttrDoesntUntap',
    AttrTapped: 1,
    AttrAttacking: 2,
    AttrFaceDown: 3,
    AttrColor: 4,
    AttrPT: 5,
    AttrAnnotation: 6,
    AttrDoesntUntap: 7,
  },
  LeaveReason: {
    1: 'OTHER',
    2: 'USER_KICKED',
    3: 'USER_LEFT',
    4: 'USER_DISCONNECTED',
    OTHER: 1,
    USER_KICKED: 2,
    USER_LEFT: 3,
    USER_DISCONNECTED: 4,
  },
  CloseReason: {
    1: 'OTHER',
    2: 'SERVER_SHUTDOWN',
    3: 'TOO_MANY_CONNECTIONS',
    4: 'BANNED',
    5: 'USERNAMEINVALID',
    6: 'USER_LIMIT_REACHED',
    7: 'DEMOTED',
    8: 'LOGGEDINELSEWERE',
  },
  RoomMessageType: {
    0: 'UserMessage',
    1: 'Welcome',
    2: 'ChatHistory',
  },
}

const ResponseCodeNames = Object.fromEntries(
  Object.entries(Enums.ResponseCode).map(([name, num]) => [num, name]),
)

// Schema entry format: [fieldNumber, propName, type, repeated?, enumMap?]
// Types: 'uint32', 'uint64', 'int32', 'sint32', 'bool', 'string', 'bytes', 'double', or a schema name.
const Schemas = {}
function def(name, fields) {
  const byTag = new Map()
  const byName = new Map()
  for (const [tag, prop, type, repeated = false, enumMap = null] of fields) {
    const spec = { tag, prop, type, repeated, enumMap }
    byTag.set(tag, spec)
    byName.set(prop, spec)
  }
  Schemas[name] = { name, fields: [...byTag.values()], byTag, byName }
}

// --- Shared ServerInfo types ---
def('Color', [
  [1, 'r', 'uint32'],
  [2, 'g', 'uint32'],
  [3, 'b', 'uint32'],
  [4, 'a', 'uint32'],
])

def('ServerInfo_User', [
  [1, 'name', 'string'],
  [2, 'user_level', 'uint32'],
  [3, 'address', 'string'],
  [4, 'real_name', 'string'],
  [6, 'country', 'string'],
  [7, 'avatar_bmp', 'bytes'],
  [8, 'id', 'sint32'],
  [9, 'server_id', 'sint32'],
  [10, 'session_id', 'uint64'],
  [11, 'accountage_secs', 'uint64'],
  [12, 'email', 'string'],
  [13, 'clientid', 'string'],
  [14, 'privlevel', 'string'],
])

def('ServerInfo_GameType', [
  [1, 'game_type_id', 'sint32'],
  [2, 'description', 'string'],
])

def('ServerInfo_Game', [
  [1, 'server_id', 'sint32'],
  [2, 'room_id', 'sint32'],
  [3, 'game_id', 'sint32'],
  [4, 'description', 'string'],
  [5, 'with_password', 'bool'],
  [6, 'max_players', 'uint32'],
  [7, 'game_types', 'sint32', true],
  [8, 'creator_info', 'ServerInfo_User'],
  [9, 'only_buddies', 'bool'],
  [10, 'only_registered', 'bool'],
  [11, 'spectators_allowed', 'bool'],
  [12, 'spectators_need_password', 'bool'],
  [13, 'spectators_can_chat', 'bool'],
  [14, 'spectators_omniscient', 'bool'],
  [15, 'share_decklists_on_load', 'bool'],
  [30, 'player_count', 'uint32'],
  [31, 'spectators_count', 'uint32'],
  [50, 'started', 'bool'],
  [51, 'start_time', 'uint32'],
  [52, 'closed', 'bool'],
  [53, 'host_info', 'ServerInfo_User'],
])

def('ServerInfo_Room', [
  [1, 'room_id', 'sint32'],
  [2, 'name', 'string'],
  [3, 'description', 'string'],
  [4, 'game_count', 'uint32'],
  [5, 'player_count', 'uint32'],
  [6, 'auto_join', 'bool'],
  [7, 'game_list', 'ServerInfo_Game', true],
  [8, 'user_list', 'ServerInfo_User', true],
  [9, 'gametype_list', 'ServerInfo_GameType', true],
  [10, 'permissionlevel', 'string'],
  [11, 'privilegelevel', 'string'],
])

def('ServerInfo_CardCounter', [
  [1, 'id', 'sint32'],
  [2, 'value', 'sint32'],
])

def('ServerInfo_Card', [
  [1, 'id', 'sint32'],
  [2, 'name', 'string'],
  [3, 'x', 'sint32'],
  [4, 'y', 'sint32'],
  [5, 'face_down', 'bool'],
  [6, 'tapped', 'bool'],
  [7, 'attacking', 'bool'],
  [8, 'color', 'string'],
  [9, 'pt', 'string'],
  [10, 'annotation', 'string'],
  [11, 'destroy_on_zone_change', 'bool'],
  [12, 'doesnt_untap', 'bool'],
  [13, 'counter_list', 'ServerInfo_CardCounter', true],
  [14, 'attach_player_id', 'sint32'],
  [15, 'attach_zone', 'string'],
  [16, 'attach_card_id', 'sint32'],
  [17, 'provider_id', 'string'],
])

def('ServerInfo_Zone', [
  [1, 'name', 'string'],
  [2, 'type', 'int32'],
  [3, 'with_coords', 'bool'],
  [4, 'card_count', 'sint32'],
  [5, 'card_list', 'ServerInfo_Card', true],
  [10, 'always_reveal_top_card', 'bool'],
  [11, 'always_look_at_top_card', 'bool'],
])

def('ServerInfo_Counter', [
  [1, 'id', 'sint32'],
  [2, 'name', 'string'],
  [3, 'counter_color', 'Color'],
  [4, 'radius', 'sint32'],
  [5, 'count', 'sint32'],
])

def('ServerInfo_Arrow', [
  [1, 'id', 'sint32'],
  [2, 'start_player_id', 'sint32'],
  [3, 'start_zone', 'string'],
  [4, 'start_card_id', 'sint32'],
  [5, 'target_player_id', 'sint32'],
  [6, 'target_zone', 'string'],
  [7, 'target_card_id', 'sint32'],
  [8, 'arrow_color', 'Color'],
])

def('ServerInfo_PlayerProperties', [
  [1, 'player_id', 'sint32'],
  [2, 'user_info', 'ServerInfo_User'],
  [3, 'spectator', 'bool'],
  [4, 'conceded', 'bool'],
  [5, 'ready_start', 'bool'],
  [6, 'deck_hash', 'string'],
  [7, 'ping_seconds', 'sint32'],
  [8, 'sideboard_locked', 'bool'],
  [9, 'judge', 'bool'],
])

def('ServerInfo_Player', [
  [1, 'properties', 'ServerInfo_PlayerProperties'],
  [3, 'zone_list', 'ServerInfo_Zone', true],
  [4, 'counter_list', 'ServerInfo_Counter', true],
  [5, 'arrow_list', 'ServerInfo_Arrow', true],
])

// --- Session commands ---
def('Command_Ping', [])
def('Command_Login', [
  [1, 'user_name', 'string'],
  [2, 'password', 'string'],
  [3, 'clientid', 'string'],
  [4, 'clientver', 'string'],
  [5, 'clientfeatures', 'string', true],
  [6, 'hashed_password', 'string'],
])
def('Command_ListRooms', [])
def('Command_JoinRoom', [[1, 'room_id', 'uint32']])
def('Command_Register', [
  [1, 'user_name', 'string'],
  [2, 'password', 'string'],
  [3, 'email', 'string'],
  [5, 'country', 'string'],
  [6, 'real_name', 'string'],
  [7, 'clientid', 'string'],
  [8, 'hashed_password', 'string'],
])
def('Command_Activate', [
  [1, 'user_name', 'string'],
  [2, 'token', 'string'],
  [3, 'clientid', 'string'],
])
def('Command_RequestPasswordSalt', [[1, 'user_name', 'string']])
def('Command_SubmitPasswordVerifier', [[1, 'password_verifier', 'string']])

def('SessionCommand', [
  [1000, 'ping', 'Command_Ping'],
  [1001, 'login', 'Command_Login'],
  [1014, 'list_rooms', 'Command_ListRooms'],
  [1015, 'join_room', 'Command_JoinRoom'],
  [1016, 'register', 'Command_Register'],
  [1017, 'activate', 'Command_Activate'],
  [1024, 'request_password_salt', 'Command_RequestPasswordSalt'],
  [1034, 'submit_password_verifier', 'Command_SubmitPasswordVerifier'],
])

// --- Room commands ---
def('Command_LeaveRoom', [])
def('Command_RoomSay', [[1, 'message', 'string']])
def('Command_CreateGame', [
  [1, 'description', 'string'],
  [2, 'password', 'string'],
  [3, 'max_players', 'uint32'],
  [4, 'only_buddies', 'bool'],
  [5, 'only_registered', 'bool'],
  [6, 'spectators_allowed', 'bool'],
  [7, 'spectators_need_password', 'bool'],
  [8, 'spectators_can_talk', 'bool'],
  [9, 'spectators_see_everything', 'bool'],
  [10, 'game_type_ids', 'uint32', true],
  [11, 'join_as_judge', 'bool'],
  [12, 'join_as_spectator', 'bool'],
  [13, 'starting_life_total', 'uint32'],
  [14, 'share_decklists_on_load', 'bool'],
])
def('Command_JoinGame', [
  [1, 'game_id', 'sint32'],
  [2, 'password', 'string'],
  [3, 'spectator', 'bool'],
  [4, 'override_restrictions', 'bool'],
  [5, 'join_as_judge', 'bool'],
])

def('RoomCommand', [
  [1000, 'leave_room', 'Command_LeaveRoom'],
  [1001, 'room_say', 'Command_RoomSay'],
  [1002, 'create_game', 'Command_CreateGame'],
  [1003, 'join_game', 'Command_JoinGame'],
])

// --- Game commands ---
def('Command_LeaveGame', [])
def('Command_GameSay', [[1, 'message', 'string']])
def('Command_Shuffle', [
  [1, 'zone_name', 'string'],
  [2, 'start', 'sint32'],
  [3, 'end', 'sint32'],
])
def('Command_Mulligan', [[7, 'number', 'uint32']])
def('Command_RollDie', [
  [1, 'sides', 'uint32'],
  [2, 'count', 'uint32'],
])
def('Command_DrawCards', [[1, 'number', 'uint32']])
def('Command_UndoDraw', [])
def('Command_FlipCard', [
  [1, 'zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'face_down', 'bool'],
  [4, 'pt', 'string'],
])
def('Command_AttachCard', [
  [1, 'start_zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'target_player_id', 'sint32'],
  [4, 'target_zone', 'string'],
  [5, 'target_card_id', 'sint32'],
])
def('Command_CreateToken', [
  [1, 'zone', 'string'],
  [2, 'card_name', 'string'],
  [3, 'color', 'string'],
  [4, 'pt', 'string'],
  [5, 'annotation', 'string'],
  [6, 'destroy_on_zone_change', 'bool'],
  [7, 'x', 'sint32'],
  [8, 'y', 'sint32'],
  [9, 'target_zone', 'string'],
  [10, 'target_card_id', 'sint32'],
  [11, 'target_mode', 'int32'],
  [12, 'card_provider_id', 'string'],
  [13, 'face_down', 'bool'],
])
def('Command_CreateArrow', [
  [1, 'start_player_id', 'sint32'],
  [2, 'start_zone', 'string'],
  [3, 'start_card_id', 'sint32'],
  [4, 'target_player_id', 'sint32'],
  [5, 'target_zone', 'string'],
  [6, 'target_card_id', 'sint32'],
  [7, 'arrow_color', 'Color'],
  [8, 'delete_in_phase', 'sint32'],
])
def('Command_DeleteArrow', [[1, 'arrow_id', 'sint32']])
def('Command_SetCardAttr', [
  [1, 'zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'attribute', 'int32', false, Enums.CardAttribute],
  [4, 'attr_value', 'string'],
])
def('Command_SetCardCounter', [
  [1, 'zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'counter_id', 'sint32'],
  [4, 'counter_value', 'sint32'],
])
def('Command_IncCardCounter', [
  [1, 'zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'counter_id', 'sint32'],
  [4, 'counter_delta', 'sint32'],
])
def('Command_ReadyStart', [
  [1, 'ready', 'bool'],
  [2, 'force_start', 'bool'],
])
def('Command_Concede', [])
def('Command_Unconcede', [])
def('Command_IncCounter', [
  [1, 'counter_id', 'sint32'],
  [2, 'delta', 'sint32'],
])
def('Command_SetCounter', [
  [1, 'counter_id', 'sint32'],
  [2, 'value', 'sint32'],
])
def('Command_NextTurn', [])
def('Command_SetActivePhase', [[1, 'phase', 'uint32']])
def('Command_DumpZone', [
  [1, 'player_id', 'sint32'],
  [2, 'zone_name', 'string'],
  [3, 'number_cards', 'sint32'],
  [4, 'is_reversed', 'bool'],
])
def('Command_RevealCards', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32', true],
  [3, 'player_id', 'sint32'],
  [4, 'grant_write_access', 'bool'],
  [5, 'top_cards', 'sint32'],
])
def('Command_RevealRandomCards', [
  [1, 'zone_name', 'string'],
  [2, 'number_of_cards', 'sint32'],
  [3, 'player_id', 'sint32'],
])
def('Command_ChangeZoneProperties', [
  [1, 'zone_name', 'string'],
  [10, 'always_reveal_top_card', 'bool'],
  [11, 'always_look_at_top_card', 'bool'],
])
def('CardToMove', [
  [1, 'card_id', 'sint32'],
  [2, 'face_down', 'bool'],
  [3, 'pt', 'string'],
  [4, 'tapped', 'bool'],
])
def('ListOfCardsToMove', [[1, 'card', 'CardToMove', true]])
def('Command_MoveCard', [
  [1, 'start_player_id', 'sint32'],
  [2, 'start_zone', 'string'],
  [3, 'cards_to_move', 'ListOfCardsToMove'],
  [4, 'target_player_id', 'sint32'],
  [5, 'target_zone', 'string'],
  [6, 'x', 'sint32'],
  [7, 'y', 'sint32'],
  [8, 'is_reversed', 'bool'],
])
def('Command_DeckSelect', [
  [1, 'deck', 'string'],
  [2, 'deck_id', 'sint32'],
])

def('GameCommand', [
  [1001, 'leave_game', 'Command_LeaveGame'],
  [1002, 'game_say', 'Command_GameSay'],
  [1003, 'shuffle', 'Command_Shuffle'],
  [1004, 'mulligan', 'Command_Mulligan'],
  [1005, 'roll_die', 'Command_RollDie'],
  [1006, 'draw_cards', 'Command_DrawCards'],
  [1007, 'undo_draw', 'Command_UndoDraw'],
  [1008, 'flip_card', 'Command_FlipCard'],
  [1009, 'attach_card', 'Command_AttachCard'],
  [1010, 'create_token', 'Command_CreateToken'],
  [1011, 'create_arrow', 'Command_CreateArrow'],
  [1012, 'delete_arrow', 'Command_DeleteArrow'],
  [1013, 'set_card_attr', 'Command_SetCardAttr'],
  [1014, 'set_card_counter', 'Command_SetCardCounter'],
  [1015, 'inc_card_counter', 'Command_IncCardCounter'],
  [1016, 'ready_start', 'Command_ReadyStart'],
  [1017, 'concede', 'Command_Concede'],
  [1018, 'inc_counter', 'Command_IncCounter'],
  [1020, 'set_counter', 'Command_SetCounter'],
  [1022, 'next_turn', 'Command_NextTurn'],
  [1023, 'set_active_phase', 'Command_SetActivePhase'],
  [1024, 'dump_zone', 'Command_DumpZone'],
  [1026, 'reveal_cards', 'Command_RevealCards'],
  [1027, 'move_card', 'Command_MoveCard'],
  [1029, 'deck_select', 'Command_DeckSelect'],
  [1031, 'change_zone_properties', 'Command_ChangeZoneProperties'],
  [1032, 'unconcede', 'Command_Unconcede'],
  [1036, 'reveal_random_cards', 'Command_RevealRandomCards'],
])

def('CommandContainer', [
  [1, 'cmd_id', 'uint64'],
  [10, 'game_id', 'uint32'],
  [20, 'room_id', 'uint32'],
  [100, 'session_command', 'SessionCommand', true],
  [101, 'game_command', 'GameCommand', true],
  [102, 'room_command', 'RoomCommand', true],
])

// --- Responses ---
def('Response_JoinRoom', [[1, 'room_info', 'ServerInfo_Room']])
def('Response_DumpZone', [[1, 'zone_info', 'ServerInfo_Zone']])
def('Response_Login', [
  [1, 'user_info', 'ServerInfo_User'],
  [2, 'buddy_list', 'ServerInfo_User', true],
  [3, 'ignore_list', 'ServerInfo_User', true],
  [4, 'denied_reason_str', 'string'],
  [5, 'denied_end_time', 'uint64'],
  [6, 'missing_features', 'string', true],
])
def('Response_Register', [
  [1, 'denied_reason_str', 'string'],
  [2, 'denied_end_time', 'uint64'],
])
def('Response_PasswordSalt', [
  [1, 'password_salt', 'string'],
  [2, 'n', 'int32'],
  [3, 'r', 'int32'],
  [4, 'p', 'int32'],
  [5, 'nonce', 'bytes'],
  [6, 'needs_migration', 'bool'],
  [7, 'scrypt_salt', 'string'],
])

def('Response', [
  [1, 'cmd_id', 'uint64'],
  [2, 'response_code', 'int32'],
  [1000, 'join_room', 'Response_JoinRoom'],
  [1004, 'dump_zone', 'Response_DumpZone'],
  [1005, 'login', 'Response_Login'],
  [1009, 'register', 'Response_Register'],
  [1017, 'password_salt', 'Response_PasswordSalt'],
])

// --- Session events ---
def('Event_ServerIdentification', [
  [1, 'server_name', 'string'],
  [2, 'server_version', 'string'],
  [3, 'protocol_version', 'uint32'],
  [4, 'server_options', 'int32'],
  [5, 'supports_challenge_response', 'bool'],
])
def('Event_ServerMessage', [[1, 'message', 'string']])
def('Event_ConnectionClosed', [
  [1, 'reason', 'int32', false, Enums.CloseReason],
  [2, 'reason_str', 'string'],
  [3, 'end_time', 'uint32'],
])
def('Event_ListRooms', [[1, 'room_list', 'ServerInfo_Room', true]])
def('Event_GameJoined', [
  [1, 'game_info', 'ServerInfo_Game'],
  [2, 'game_types', 'ServerInfo_GameType', true],
  [3, 'host_id', 'sint32'],
  [4, 'player_id', 'sint32'],
  [5, 'spectator', 'bool'],
  [6, 'resuming', 'bool'],
  [7, 'judge', 'bool'],
])

def('SessionEvent', [
  [500, 'server_identification', 'Event_ServerIdentification'],
  [1000, 'server_message', 'Event_ServerMessage'],
  [1002, 'connection_closed', 'Event_ConnectionClosed'],
  [1004, 'list_rooms', 'Event_ListRooms'],
  [1009, 'game_joined', 'Event_GameJoined'],
])

// --- Room events ---
def('Event_LeaveRoom', [[1, 'name', 'string']])
def('Event_JoinRoom', [[1, 'user_info', 'ServerInfo_User']])
def('Event_RoomSay', [
  [1, 'name', 'string'],
  [2, 'message', 'string'],
  [3, 'message_type', 'int32', false, Enums.RoomMessageType],
  [4, 'time_of', 'uint64'],
])
def('Event_ListGames', [[1, 'game_list', 'ServerInfo_Game', true]])

def('RoomEvent', [
  [1, 'room_id', 'sint32'],
  [1000, 'leave_room', 'Event_LeaveRoom'],
  [1001, 'join_room', 'Event_JoinRoom'],
  [1002, 'room_say', 'Event_RoomSay'],
  [1003, 'list_games', 'Event_ListGames'],
])

// --- Game events (extension names match Match.apply in app/feed.cjs) ---
def('Event_Join', [[1, 'player_properties', 'ServerInfo_PlayerProperties']])
def('Event_Leave', [[1, 'reason', 'int32', false, Enums.LeaveReason]])
def('Event_GameClosed', [])
def('Event_Kicked', [])
def('Event_GameStateChanged', [
  [1, 'player_list', 'ServerInfo_Player', true],
  [2, 'game_started', 'bool'],
  [3, 'active_player_id', 'sint32'],
  [4, 'active_phase', 'sint32'],
  [5, 'seconds_elapsed', 'uint32'],
])
def('Event_PlayerPropertiesChanged', [[1, 'player_properties', 'ServerInfo_PlayerProperties']])
def('Event_GameSay', [[1, 'message', 'string']])
def('Event_CreateArrow', [[1, 'arrow_info', 'ServerInfo_Arrow']])
def('Event_DeleteArrow', [[1, 'arrow_id', 'sint32']])
def('Event_CreateCounter', [[1, 'counter_info', 'ServerInfo_Counter']])
def('Event_SetCounter', [
  [1, 'counter_id', 'sint32'],
  [2, 'value', 'sint32'],
])
def('Event_DelCounter', [[1, 'counter_id', 'sint32']])
def('Event_DrawCards', [
  [1, 'number', 'sint32'],
  [2, 'cards', 'ServerInfo_Card', true],
])
def('Event_RevealCards', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32', true],
  [3, 'other_player_id', 'sint32'],
  [4, 'cards', 'ServerInfo_Card', true],
  [5, 'grant_write_access', 'bool'],
  [6, 'number_of_cards', 'uint32'],
])
def('Event_Shuffle', [
  [1, 'zone_name', 'string'],
  [2, 'start', 'sint32'],
  [3, 'end', 'sint32'],
])
def('Event_RollDie', [
  [1, 'sides', 'uint32'],
  [2, 'value', 'uint32'],
  [3, 'values', 'uint32', true],
])
def('Event_MoveCard', [
  [1, 'card_id', 'sint32'],
  [2, 'card_name', 'string'],
  [3, 'start_player_id', 'sint32'],
  [4, 'start_zone', 'string'],
  [5, 'position', 'sint32'],
  [6, 'target_player_id', 'sint32'],
  [7, 'target_zone', 'string'],
  [8, 'x', 'sint32'],
  [9, 'y', 'sint32'],
  [10, 'new_card_id', 'sint32'],
  [11, 'face_down', 'bool'],
  [12, 'new_card_provider_id', 'string'],
])
def('Event_FlipCard', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'card_name', 'string'],
  [4, 'face_down', 'bool'],
  [5, 'card_provider_id', 'string'],
])
def('Event_DestroyCard', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'uint32'],
])
def('Event_AttachCard', [
  [1, 'start_zone', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'target_player_id', 'sint32'],
  [4, 'target_zone', 'string'],
  [5, 'target_card_id', 'sint32'],
])
def('Event_CreateToken', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'card_name', 'string'],
  [4, 'color', 'string'],
  [5, 'pt', 'string'],
  [6, 'annotation', 'string'],
  [7, 'destroy_on_zone_change', 'bool'],
  [8, 'x', 'sint32'],
  [9, 'y', 'sint32'],
  [10, 'card_provider_id', 'string'],
  [11, 'face_down', 'bool'],
])
def('Event_SetCardAttr', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'attribute', 'int32', false, Enums.CardAttribute],
  [4, 'attr_value', 'string'],
])
def('Event_SetCardCounter', [
  [1, 'zone_name', 'string'],
  [2, 'card_id', 'sint32'],
  [3, 'counter_id', 'sint32'],
  [4, 'counter_value', 'sint32'],
])
def('Event_SetActivePlayer', [[1, 'active_player_id', 'sint32']])
def('Event_SetActivePhase', [[1, 'phase', 'sint32']])
def('Event_DumpZone', [
  [1, 'zone_owner_id', 'sint32'],
  [2, 'zone_name', 'string'],
  [3, 'number_cards', 'sint32'],
  [4, 'is_reversed', 'bool'],
])
def('Event_ChangeZoneProperties', [
  [1, 'zone_name', 'string'],
  [10, 'always_reveal_top_card', 'bool'],
  [11, 'always_look_at_top_card', 'bool'],
])

def('GameEvent', [
  [1, 'player_id', 'sint32'],
  [1000, '[Event_Join.ext]', 'Event_Join'],
  [1001, '[Event_Leave.ext]', 'Event_Leave'],
  [1002, '[Event_GameClosed.ext]', 'Event_GameClosed'],
  [1004, '[Event_Kicked.ext]', 'Event_Kicked'],
  [1005, '[Event_GameStateChanged.ext]', 'Event_GameStateChanged'],
  [1007, '[Event_PlayerPropertiesChanged.ext]', 'Event_PlayerPropertiesChanged'],
  [1009, '[Event_GameSay.ext]', 'Event_GameSay'],
  [2000, '[Event_CreateArrow.ext]', 'Event_CreateArrow'],
  [2001, '[Event_DeleteArrow.ext]', 'Event_DeleteArrow'],
  [2002, '[Event_CreateCounter.ext]', 'Event_CreateCounter'],
  [2003, '[Event_SetCounter.ext]', 'Event_SetCounter'],
  [2004, '[Event_DelCounter.ext]', 'Event_DelCounter'],
  [2005, '[Event_DrawCards.ext]', 'Event_DrawCards'],
  [2006, '[Event_RevealCards.ext]', 'Event_RevealCards'],
  [2007, '[Event_Shuffle.ext]', 'Event_Shuffle'],
  [2008, '[Event_RollDie.ext]', 'Event_RollDie'],
  [2009, '[Event_MoveCard.ext]', 'Event_MoveCard'],
  [2010, '[Event_FlipCard.ext]', 'Event_FlipCard'],
  [2011, '[Event_DestroyCard.ext]', 'Event_DestroyCard'],
  [2012, '[Event_AttachCard.ext]', 'Event_AttachCard'],
  [2013, '[Event_CreateToken.ext]', 'Event_CreateToken'],
  [2014, '[Event_SetCardAttr.ext]', 'Event_SetCardAttr'],
  [2015, '[Event_SetCardCounter.ext]', 'Event_SetCardCounter'],
  [2016, '[Event_SetActivePlayer.ext]', 'Event_SetActivePlayer'],
  [2017, '[Event_SetActivePhase.ext]', 'Event_SetActivePhase'],
  [2018, '[Event_DumpZone.ext]', 'Event_DumpZone'],
  [2020, '[Event_ChangeZoneProperties.ext]', 'Event_ChangeZoneProperties'],
])

def('GameEventContainer', [
  [1, 'game_id', 'uint32'],
  [2, 'event_list', 'GameEvent', true],
  [4, 'seconds_elapsed', 'uint32'],
  [5, 'forced_by_judge', 'uint32'],
])

def('ServerMessage', [
  [1, 'message_type', 'int32'],
  [2, 'response', 'Response'],
  [3, 'session_event', 'SessionEvent'],
  [4, 'game_event_container', 'GameEventContainer'],
  [5, 'room_event', 'RoomEvent'],
])

function encodeValue(spec, value, out) {
  const { tag, type, enumMap } = spec
  if (type === 'string') {
    const bytes = Buffer.from(String(value), 'utf8')
    encodeVarint((tag << 3) | 2, out)
    encodeVarint(bytes.length, out)
    for (let i = 0; i < bytes.length; i++) out.push(bytes[i])
    return
  }
  if (type === 'bytes') {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
    encodeVarint((tag << 3) | 2, out)
    encodeVarint(bytes.length, out)
    for (let i = 0; i < bytes.length; i++) out.push(bytes[i])
    return
  }
  if (Schemas[type]) {
    const nested = encode(type, value || {})
    encodeVarint((tag << 3) | 2, out)
    encodeVarint(nested.length, out)
    for (let i = 0; i < nested.length; i++) out.push(nested[i])
    return
  }
  if (type === 'double') {
    const b = Buffer.allocUnsafe(8)
    b.writeDoubleLE(Number(value), 0)
    encodeVarint((tag << 3) | 1, out)
    for (let i = 0; i < 8; i++) out.push(b[i])
    return
  }
  encodeVarint((tag << 3) | 0, out)
  if (type === 'bool') encodeVarint(value ? 1 : 0, out)
  else if (type === 'sint32') encodeVarint(zigzagEncode32(Number(value)), out)
  else if (type === 'uint32') encodeVarint(Number(value) >>> 0, out)
  else if (type === 'uint64') encodeVarint(typeof value === 'bigint' ? value : BigInt(value), out)
  else if (type === 'int32') {
    const resolved = enumMap && typeof value === 'string' && value in enumMap ? enumMap[value] : value
    encodeVarint(Number(resolved), out)
  } else throw new Error('Unknown protobuf field type: ' + type)
}

function encode(schemaName, obj = {}) {
  const schema = Schemas[schemaName]
  if (!schema) throw new Error('Unknown schema: ' + schemaName)
  const out = []
  for (const spec of schema.fields) {
    const val = obj[spec.prop]
    if (val === undefined || val === null) continue
    if (spec.repeated) {
      const list = Array.isArray(val) ? val : [val]
      for (const item of list) {
        if (item !== undefined && item !== null) encodeValue(spec, item, out)
      }
    } else {
      encodeValue(spec, val, out)
    }
  }
  return Buffer.from(out)
}

function decodeScalar(spec, raw) {
  switch (spec.type) {
    case 'bool':
      return raw !== 0n
    case 'sint32':
      return zigzagDecode32(raw)
    case 'uint32':
      return Number(raw & 0xffffffffn) >>> 0
    case 'uint64':
      return raw <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw) : raw.toString()
    case 'int32': {
      const num = Number(BigInt.asIntN(32, raw))
      return spec.enumMap && num in spec.enumMap ? spec.enumMap[num] : num
    }
    default:
      return Number(raw)
  }
}

function decodeRange(schemaName, buf, start, end) {
  const schema = Schemas[schemaName]
  if (!schema) throw new Error('Unknown schema: ' + schemaName)
  const out = Object.create(null)
  const state = { pos: start, end }
  while (state.pos < state.end) {
    const header = decodeVarint(buf, state)
    const tag = Number(header >> 3n)
    const wire = Number(header & 7n)
    const spec = schema.byTag.get(tag)
    if (!spec) {
      skipField(buf, state, wire)
      continue
    }
    const push = (v) => {
      if (spec.repeated) {
        if (!out[spec.prop]) out[spec.prop] = []
        out[spec.prop].push(v)
      } else {
        out[spec.prop] = v
      }
    }
    if (spec.type === 'string') {
      if (wire !== 2) {
        skipField(buf, state, wire)
        continue
      }
      const len = Number(decodeVarint(buf, state))
      if (state.pos + len > state.end) throw new Error('Truncated string')
      push(buf.toString('utf8', state.pos, state.pos + len))
      state.pos += len
    } else if (spec.type === 'bytes') {
      if (wire !== 2) {
        skipField(buf, state, wire)
        continue
      }
      const len = Number(decodeVarint(buf, state))
      if (state.pos + len > state.end) throw new Error('Truncated bytes')
      push(Buffer.from(buf.subarray(state.pos, state.pos + len)))
      state.pos += len
    } else if (Schemas[spec.type]) {
      if (wire !== 2) {
        skipField(buf, state, wire)
        continue
      }
      const len = Number(decodeVarint(buf, state))
      if (state.pos + len > state.end) throw new Error('Truncated nested message')
      push(decodeRange(spec.type, buf, state.pos, state.pos + len))
      state.pos += len
    } else if (spec.type === 'double') {
      if (wire !== 1 || state.pos + 8 > state.end) throw new Error('Truncated double')
      push(buf.readDoubleLE(state.pos))
      state.pos += 8
    } else if (spec.repeated && wire === 2) {
      const len = Number(decodeVarint(buf, state))
      const stop = state.pos + len
      if (stop > state.end) throw new Error('Truncated packed repeated field')
      while (state.pos < stop) push(decodeScalar(spec, decodeVarint(buf, state)))
    } else if (wire === 0) {
      push(decodeScalar(spec, decodeVarint(buf, state)))
    } else {
      skipField(buf, state, wire)
    }
  }
  return out
}

function decode(schemaName, input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input)
  return decodeRange(schemaName, buf, 0, buf.length)
}

module.exports = {
  encode,
  decode,
  Enums,
  ResponseCodeNames,
  Schemas,
}
