cmake_minimum_required(VERSION 3.21)
project(qt_editor_probe LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
find_package(Qt6 6.8 REQUIRED COMPONENTS Quick)
qt_standard_project_setup(REQUIRES 6.8)

qt_add_executable(qt-editor-probe main.cpp)
qt_add_qml_module(qt-editor-probe URI Probe QML_FILES Editor.qml)
target_link_libraries(qt-editor-probe PRIVATE Qt6::Quick)
if(WIN32)
    target_link_libraries(qt-editor-probe PRIVATE psapi)
endif()

# A folder with everything it needs, so the maintainer can try it without installing Qt.
if(UNIX AND NOT APPLE)
    install(TARGETS qt-editor-probe RUNTIME DESTINATION bin)
    install(FILES "${CMAKE_BINARY_DIR}/chapter.txt" DESTINATION . OPTIONAL)
    qt_generate_deploy_qml_app_script(TARGET qt-editor-probe OUTPUT_SCRIPT deploy_script NO_UNSUPPORTED_PLATFORM_ERROR)
    install(SCRIPT ${deploy_script})
endif()
