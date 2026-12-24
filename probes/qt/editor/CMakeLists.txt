cmake_minimum_required(VERSION 3.21)
project(qt_editor_probe LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
find_package(Qt6 6.4 REQUIRED COMPONENTS Quick)
qt_standard_project_setup()

qt_add_executable(qt-editor-probe main.cpp)
qt_add_resources(qt-editor-probe qml PREFIX "/" FILES Editor.qml)
target_link_libraries(qt-editor-probe PRIVATE Qt6::Quick)
if(WIN32)
    target_link_libraries(qt-editor-probe PRIVATE psapi)
endif()
